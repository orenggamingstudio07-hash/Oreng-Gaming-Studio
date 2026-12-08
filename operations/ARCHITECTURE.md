# Operations Microservice — Layer-by-Layer Architecture & Flow Guide

This document explains how the `operations` microservice works **layer by layer** and **step by step**, including how it integrates with `backend` (admin/catalog API) and MongoDB.

---

## 1. High-Level System Architecture

The platform separates **management/catalog data** (`backend`) from **runtime player operations** (`operations`):

- **`admin` (React/Vite)** manages Operators and Games through `backend`.
- **`backend` (Express + MongoDB `gamotech-games-admin`)** owns the `Operator` and `Game` models and exposes internal lookup endpoints for `operations`.
- **`operations` (Express + MongoDB `operations`)** handles partner-facing runtime APIs (login/session creation, game list, provider list, and game launch redirects) and stores `PlayerSession` + `SessionEvent` records in its own database.

```mermaid
flowchart TD
    Admin["Admin Panel (React)"] -->|"CRUD Operators & Games"| Backend["Backend Service (:5001)"]
    Backend --> AdminDB[("MongoDB: gamotech-games-admin\n(Operator, Game, Admin)")]

    Partner["Operator Backend"] -->|"POST /:partner_code\nopType 1050 / 1070 / 1071"| Ops["Operations Microservice (:3000)"]
    Player["Player Browser"] -->|"GET /:partner_code/launch/:gid/:token"| Ops

    Ops -->|"GET /operators/partner/:code\nGET /games?status=ACTIVE\nGET /games/lookup/:gid"| Backend
    Ops --> OpsDB[("MongoDB: operations\n(PlayerSession, SessionEvent)")]
    Ops -->|"302 Redirect with session params"| GameServer["Game Launch URL"]
```

---

## 2. Directory & File Map

```text
operations/
├── index.js                         # Layer 1: Express app bootstrap, middleware, error handlers
├── config/
│   └── db.js                        # Layer 2: MongoDB connection (MONGO_URI)
├── model/
│   ├── playerSession.js             # Layer 3: PlayerSession schema & indexes
│   └── sessionEvent.js              # Layer 3: SessionEvent audit log schema & indexes
├── services/
│   ├── backendApi.js                # Layer 4: HTTP client to backend (Operator & Game lookups)
│   └── seamlessWallet.js            # Layer 4: Outbound seamless callbacks to operator (2051 / 2052)
├── routes/
│   ├── sessionRoute.js              # Layer 5: Partner API & game launch routes
│   └── walletRoute.js               # Layer 5: Internal game-server wallet routes (/api/v1/wallet)
├── controllers/
│   ├── sessionController.js         # Layer 6: Auth, validation, opType dispatcher, launch logic
│   └── walletController.js          # Layer 6: Seamless balance (2051) & credit transfer (2052)
├── .env                             # Local runtime secrets (gitignored)
├── .env.example                     # Environment variable template
└── package.json                     # ESM ("type": "module"), Express 5, Mongoose 9, dotenv
```

Supporting internal endpoints in `backend/`:
- `backend/controllers/operatorController.js` + `backend/routes/operatorRoute.js` → `GET /api/v1/operators/partner/:partnerCode`
- `backend/controllers/gameController.js` + `backend/routes/gameRoute.js` → `GET /api/v1/games/lookup/:gid` and `GET /api/v1/games?status=ACTIVE`

---

## 3. Layer-by-Layer Breakdown

### Layer 1 — Application Bootstrap & Global Middleware (`operations/index.js`)

1. Loads environment variables immediately via `import 'dotenv/config'`.
2. Creates the Express app and sets `app.set('trust proxy', true)` so client IPs resolve accurately behind reverse proxies (Nginx, Render, Cloudflare, ALB).
3. Connects to MongoDB via `connectDB()`.
4. Parses JSON request bodies via `express.json()`.
5. Exposes `GET /health` for liveness/readiness probes (`{ success: true, service: 'operations', status: 'ok' }`).
6. Mounts `sessionRouter` at `/` so partner endpoints match `POST /:partner_code` and `GET /:partner_code/launch/:gid/:token`.
7. Registers a global error handler that catches malformed JSON (`SyntaxError`, HTTP 400) and any unhandled runtime error (HTTP 500), always returning the partner protocol error envelope:
   ```json
   { "status": false, "message": "ERR-0000: Generic error." }
   ```
8. Starts listening on `process.env.PORT || 3000`.

---

### Layer 2 — Database Connection (`operations/config/db.js`)

- Reads `MONGO_URI` (or fallback `MONGODB_URI`).
- Fails fast (`process.exit(1)`) if the URI is missing or MongoDB cannot connect.
- Connects Mongoose to the dedicated `operations` database so high-volume session and event writes stay isolated from the admin database.

---

### Layer 3 — Data Models (`operations/model/`)

#### 3.1 `PlayerSession` (`operations/model/playerSession.js`)
Tracks the full lifecycle of a single player launch session:

| Field Group | Fields | Notes |
| --- | --- | --- |
| Operator | `operator_id` (ObjectId ref `Operator`, indexed), `partner_code` (String, indexed) | Links session back to the operator |
| Player | `user_id` (optional), `username` (required), `currency` (optional, uppercase), `lang` (optional, lowercase) | Mirrors `opType: 1050` login payload |
| Launch | `opType` (required), `gid` (optional), `extsess` (optional), `session_token` (required, unique, `select: false`), `launch_url` (optional) | `session_token` is hidden by default unless `.select('+session_token')` is used; `extsess` is saved at launch for operations `2051`/`2052` |
| Callbacks | `close_url` (optional), `callback_url` (optional) | Where the player exits and where callbacks go |
| Lifecycle | `status` (`created` \| `active` \| `closed` \| `expired` \| `failed`, indexed) | Starts as `created`, transitions to `active` on launch or `expired` past `expires_at` |
| Timing | `started_at`, `expires_at`, `closed_at`, `createdAt`, `updatedAt` | `timestamps: true`, `versionKey: false` |
| Context | `ip_address`, `user_agent`, `metadata` (Mixed) | Captures client request metadata and resolved game info |

Indexes:
- `{ operator_id: 1 }`
- `{ partner_code: 1 }`
- `{ session_token: 1 }` (`unique: true`)
- `{ status: 1 }`
- Compound `{ operator_id: 1, user_id: 1, createdAt: -1 }` for fast per-player session history lookups.

#### 3.2 `SessionEvent` (`operations/model/sessionEvent.js`)
Immutable audit trail of session events:

- Fields: `session_id` (ref `PlayerSession`, indexed), `operator_id` (ref `Operator`), `event_type` (`session_created` | `game_opened` | `game_closed` | `session_expired` | `session_failed` | `callback_received`), `event_data` (Mixed), `created_at` (Date, default `Date.now`).
- Index: `{ session_id: 1, created_at: -1 }` for chronological event timelines per session.

---

### Layer 4 — Backend Integration Service (`operations/services/backendApi.js`)

Rather than duplicating `Operator` and `Game` models or opening a second DB connection, `operations` queries `backend` over HTTP using Node's built-in `fetch` (with an 8-second `AbortSignal.timeout(8000)`):

| Helper Function | Backend Endpoint Called | Purpose |
| --- | --- | --- |
| `fetchOperatorByPartnerCode(partnerCode)` | `GET ${BACKEND_API_URL}/operators/partner/:partnerCode` | Fetches operator status, `private_api_key`, `api_key_hash`, `allowed_currencies`, `allowed_callback_domains`, `ip_whitelist` |
| `fetchGameByGid(gid)` | `GET ${BACKEND_API_URL}/games/lookup/:gid` | Resolves a game by Mongo `_id`, uppercase `code`, lowercase `slug`, or `metadata.gid` |
| `fetchActiveGames()` | `GET ${BACKEND_API_URL}/games?status=ACTIVE` | Fetches all active games for `opType: 1071` (game list) and `opType: 1070` (provider list) |

If `INTERNAL_SERVICE_KEY` is configured in `.env`, `backendApi.js` automatically sends `X-Internal-Key`, which `backend` verifies using `crypto.timingSafeEqual`.

---

### Layer 5 — Routing Layer (`operations/routes/sessionRoute.js`)

Two routes handle all current partner flows:

1. `GET /:partner_code/launch/:gid/:token` → `launchGame`
2. `POST /:partner_code` → `handlePartnerOperation` (dispatches internally on `req.body.opType`)

---

### Layer 6 — Controller & Business Logic (`operations/controllers/sessionController.js`)

Split cleanly into:
- **Shared Partner Security Gate (`handlePartnerOperation`)**: Runs once for every `POST /:partner_code` request before dispatching on `opType`.
- **Operation Handlers**:
  - `opType: 1050` → `handleLoginOperation` (create session & return token)
  - `opType: 1070` → `handleProviderListOperation` (return enabled providers)
  - `opType: 1071` → `handleGameListOperation` (return active games)
- **Player Redirect Handler (`launchGame`)**: Validates the session token, activates the session, logs `game_opened`, and issues a `302` redirect to the game URL.

---

## 4. Step-by-Step Request Flows

### Flow A — Operator Onboarding (Prerequisite in Admin + Backend)

1. Admin opens **Operators → Add Operator** in the Admin Panel.
2. Backend creates an `Operator` document in `gamotech-games-admin` with:
   - `partner_code` (unique, uppercase, e.g. `ALPHA-TEST`)
   - `operator_name`
   - `api_key_hash` (SHA-256 hash of generated API key)
   - `private_api_key` (used in `Api-Key` header and MD5 signing)
   - `allowed_currencies`, `allowed_callback_domains`, `ip_whitelist`, `status`
3. Admin shares `partner_code` and `private_api_key` with the operator partner.

---

### Flow B — Shared Security Gate on `POST /:partner_code`

Every `POST /:partner_code` call passes through these exact checks in order:

1. **Extract & normalize `partner_code`** from URL params (`trim().toUpperCase()`).
2. **Fetch Operator** from `backend` via `fetchOperatorByPartnerCode(partnerCode)`. If not found → `404 ERR-0001`.
3. **Check Operator Status**: Must be `'active'`. If `'inactive'` or `'suspended'` → `403 ERR-0002`.
4. **Enforce `ip_whitelist`**: Extracts client IP (`X-Forwarded-For` → `req.ip` → `socket.remoteAddress`, stripping `::ffff:`). If `operator.ip_whitelist` is non-empty, verifies exact IP match, wildcard `*`, or IPv4 CIDR match (e.g. `203.0.113.0/24`). Otherwise → `403 ERR-0003`.
5. **Verify `Api-Key` Header**: Compares `req.headers['api-key']` against `operator.private_api_key` using `crypto.timingSafeEqual`. If missing/mismatched → `401 ERR-0004`.
6. **Read `opType`**: Coerces integer or string `req.body.opType` to a trimmed string and dispatches to `1050`, `1070`, or `1071`. Missing or unsupported `opType` → `400 ERR-0005`.

---

### Flow C — Fetch Game List (`opType: 1071`) & Provider List (`opType: 1070`)

```mermaid
sequenceDiagram
    participant Partner as Operator Backend
    participant Ops as Operations (:3000)
    participant Backend as Backend (:5001)

    Partner->>Ops: POST /:partner_code (Api-Key, { opType: 1071, currency? })
    Ops->>Backend: GET /api/v1/operators/partner/:partnerCode
    Backend-->>Ops: Operator doc
    Note over Ops: Validate status, IP whitelist, Api-Key, optional currency
    Ops->>Backend: GET /api/v1/games?status=ACTIVE
    Backend-->>Ops: Active Game[]
    Note over Ops: Exclude maintenanceMode games,\nintersect currencies, map to spec fields
    Ops-->>Partner: 200 { status: true, message: [ { id, name, media, provider, device, currencies } ] }
```

**Step by step (`opType: 1071`):**
1. Passes the Shared Security Gate (Flow B).
2. If optional `currency` is sent: validates it is a 3-letter ISO code (`^[A-Z]{3}$`) and included in `operator.allowed_currencies` (when configured).
3. Calls `fetchActiveGames()` (`GET /api/v1/games?status=ACTIVE`).
4. Skips any game with `maintenanceMode: true`.
5. Computes each game's `currencies` by intersecting `game.supportedCurrencies` with `operator.allowed_currencies` (when both are non-empty). Filters out games not supporting the requested `currency` filter.
6. Resolves each game's `id` (`metadata.gid` → numeric `code` → string `code` → `_id`), `media` (`thumbnail || icon || banner`), `provider`, and `device` (defaults to `["desktop", "mobile"]`).
7. Returns `200`:
   ```json
   {
     "status": true,
     "message": [
       {
         "id": 1234,
         "name": "Teen Patti",
         "media": "https://cdn.example.com/teen-patti.png",
         "provider": "gamotech",
         "device": ["desktop", "mobile"],
         "currencies": ["INR", "USD"]
       }
     ]
   }
   ```

*(Sending `{"opType": 1070}` runs the same security/currency checks and returns distinct providers as `[{ id, code, image, name }]`.)*

---

### Flow D — Player Login / Session Creation (`opType: 1050`)

```mermaid
sequenceDiagram
    participant Partner as Operator Backend
    participant Ops as Operations (:3000)
    participant Backend as Backend (:5001)
    participant OpsDB as MongoDB (operations)

    Partner->>Ops: POST /:partner_code (Api-Key, { opType: 1050, username, md5, ... })
    Ops->>Backend: GET /api/v1/operators/partner/:partnerCode
    Backend-->>Ops: Operator doc (+private_api_key)
    Note over Ops: Validate status, IP, Api-Key,\nmandatory fields, MD5, currency, URLs/domains
    Ops->>OpsDB: Insert PlayerSession (status: "created")
    Ops->>OpsDB: Insert SessionEvent (event_type: "session_created")
    Ops-->>Partner: 200 { status: true, message: "<session_token>" }
```

**Step by step:**
1. Passes the Shared Security Gate (Flow B).
2. Validates mandatory login fields: `username` and `md5` (in addition to `opType: "1050"`).
3. Computes expected MD5:
   ```text
   md5((user_id || username) + operator.private_api_key)
   ```
   Compares case-insensitively with `crypto.timingSafeEqual`. Mismatch → `401 ERR-0006`.
4. If optional `currency` is provided: validates 3-letter ISO format and `operator.allowed_currencies` membership (`400 ERR-0007`).
5. If optional `close_url` is provided: validates `http://` or `https://` URL (`400 ERR-0008`).
6. If optional `callback_url` is provided: validates HTTP(S) URL (`400 ERR-0008`) and verifies hostname against `operator.allowed_callback_domains` (`403 ERR-0009`).
7. Determines `session_token`:
   - Uses caller's `token` if supplied (returns `409 ERR-0010` if duplicate).
   - Otherwise generates a fresh token formatted as `xxxxxxxx-xxxxxxxx-xxxxxxxx-xxxxxxxx` (16 random bytes in 4 groups of 8 hex chars).
8. Computes `expires_at = now + SESSION_TTL_SECONDS` (default `3600s`).
9. Saves `PlayerSession` with `status: 'created'` and logs a `session_created` `SessionEvent`.
10. Responds `200`:
    ```json
    { "status": true, "message": "1e5e5ad8-a2b09164-b240b1f1-e1ef5c62" }
    ```

---

### Flow E — Game Launch Redirect (`GET /:partner_code/launch/:gid/:token`)

```mermaid
sequenceDiagram
    participant Player as Player Browser
    participant Ops as Operations (:3000)
    participant OpsDB as MongoDB (operations)
    participant Backend as Backend (:5001)
    participant Game as Game Server

    Player->>Ops: GET /:partner_code/launch/:gid/:token?extsess=...&lang=...
    Ops->>OpsDB: Find PlayerSession (partner_code + session_token)
    OpsDB-->>Ops: PlayerSession
    Note over Ops: Check status != closed/failed and not expired
    par Parallel lookups
        Ops->>Backend: GET /api/v1/operators/partner/:partnerCode
        Ops->>Backend: GET /api/v1/games/lookup/:gid
    end
    Backend-->>Ops: Operator & Game docs
    Note over Ops: Verify operator active & game ACTIVE (!maintenanceMode)
    Ops->>OpsDB: Update PlayerSession (status: "active", gid, extsess, lang, started_at, launch_url)
    Ops->>OpsDB: Insert SessionEvent (event_type: "game_opened")
    Ops-->>Player: 302 Redirect -> game.launchUrl?token=...&gid=...&extsess=...&lang=...
    Player->>Game: Loads game
```

**Step by step:**
1. Reads mandatory path parameters `partner_code`, `gid`, `token` and optional query parameters `extsess`, `lang`.
2. Looks up `PlayerSession` by `{ partner_code, session_token: token }` (selecting `+session_token`). Not found → `404 ERR-0011`.
3. Rejects `closed` or `failed` sessions (`403 ERR-0012`).
4. Checks expiration (`status === 'expired'` or `Date.now() > expires_at`): if expired, persists `status = 'expired'`, logs a `session_expired` `SessionEvent`, and returns `410 ERR-0013`.
5. Fetches Operator and Game in parallel from `backend`:
   - Operator must exist and have `status === 'active'` (`403 ERR-0002`).
   - Game must exist (`404 ERR-0014`), have `status === 'ACTIVE'`, and `maintenanceMode === false` (`503 ERR-0015`).
   - `game.launchUrl` must be a valid HTTP(S) URL (`500 ERR-0016`).
6. Appends launch parameters (`token`, `partner_code`, `gid`, `game_code`, `username`, `user_id`, `currency`, `lang`, `extsess`, `close_url`) to `game.launchUrl`.
7. Updates `PlayerSession`: sets `status = 'active'`, `gid`, `extsess` (preserved for operations `2051`/`2052`), `lang`, `started_at`, `launch_url`, and game metadata.
8. Inserts a `game_opened` `SessionEvent`.
9. Returns `HTTP 302 Found` redirecting the player to the assembled game launch URL.

---

### Flow F — Seamless User Balance Callback (`opType: 2051`)

```mermaid
sequenceDiagram
    participant Game as Game Server
    participant Ops as Operations (:3000)
    participant OpsDB as MongoDB (operations)
    participant Backend as Backend (:5001)
    participant Partner as Operator Callback Endpoint

    Game->>Ops: POST /api/v1/wallet/balance { token }
    Ops->>OpsDB: Find PlayerSession (+session_token)
    Ops->>Backend: GET /api/v1/operators/partner/:partnerCode
    Backend-->>Ops: Operator (+private_api_key, allowed_callback_domains)
    Ops->>Partner: POST callback_url (Api-Key: private_api_key)\n{ opType: 2051, token, user_id, extsess? }
    Partner-->>Ops: 200 { status: true, message: 52.75 }
    Ops->>OpsDB: Insert SessionEvent (event_type: "callback_received")
    Ops-->>Game: 200 { status: true, message: 52.75 }
```

**Step by step:**
1. Game server calls `POST /api/v1/wallet/balance` with `{ token }` (and optional `partner_code`, plus `X-Internal-Key` if `INTERNAL_SERVICE_KEY` is configured).
2. `operations` validates the session exists, is not closed/failed/expired, and has a `callback_url`.
3. Fetches the active operator from `backend` and checks `callback_url` against `operator.allowed_callback_domains`.
4. Sends `POST <callback_url>` with `Content-Type: application/json; charset=utf-8`, `Api-Key: <private_api_key>`, and JSON body `{ opType: 2051, token, user_id }` (including `extsess` only when sent via the launcher).
5. Validates the operator response `{ status: true, message: <Float> }`, logs a `callback_received` `SessionEvent`, and returns `{ status: true, message: <balance> }` to the game server.

---

### Flow G — Seamless Credit Transfer Callback (`opType: 2052`)

**Endpoint:** `POST /api/v1/wallet/credit-transfer`

**Step by step:**
1. Game server calls `POST /api/v1/wallet/credit-transfer` with `{ token, bet, win, gid, game_type, tranid, ttype?, roundid?, partner_code?, user_id? }`.
2. Validates `bet >= 0`, `win >= 0`, `game_type` (`bet`, `win`, `spin`, `freespin`, `bonus`, `gamble`, `gamble_collect`, `tip`, `commission`, `refund`), `tranid`, and `ttype` (`1` normal play or `2` refund).
3. Looks up `PlayerSession` by `token` (or latest session by `{ partner_code, user_id }` for late settlements).
4. **Late prize/refund support:** Allows `win > 0`, `ttype === 2`, or `game_type === 'refund'` even on `closed` or `expired` sessions (e.g., Lottery / Virtual Sports prize delivery), while rejecting new debit-only plays on closed/expired sessions.
5. Sends `POST <callback_url>` with `Api-Key: <private_api_key>` and `{ opType: 2052, token, user_id, bet, win, gid, game_type, tranid, ttype, roundid?, extsess? }`.
6. Validates `{ status: true, message: <Float> }`, records a `callback_received` `SessionEvent`, and returns `{ status: true, message: <balance> }`.

---

## 5. Error Codes Reference

All errors return `{ "status": false, "message": "ERR-xxxx: ..." }`:

| Code | HTTP | Meaning |
| --- | --- | --- |
| `ERR-0000` | `400` / `500` | Generic error (malformed JSON or unexpected internal failure) |
| `ERR-0001` | `400` / `404` | Missing or unknown `partner_code` |
| `ERR-0002` | `403` | Operator account is not `active` |
| `ERR-0003` | `403` | Client IP is not in `operator.ip_whitelist` |
| `ERR-0004` | `401` | Missing or invalid `Api-Key` header |
| `ERR-0005` | `400` | Missing required parameter(s) or unsupported `opType` |
| `ERR-0006` | `401` | Invalid `md5` signature |
| `ERR-0007` | `400` | Invalid 3-letter ISO currency or currency not in `operator.allowed_currencies` |
| `ERR-0008` | `400` | Invalid `close_url` or `callback_url` |
| `ERR-0009` | `403` | `callback_url` hostname not in `operator.allowed_callback_domains` |
| `ERR-0010` | `409` | Caller-supplied `token` already exists (must be unique) |
| `ERR-0011` | `404` | Invalid `token` / `partner_code` pair on launch |
| `ERR-0012` | `403` | Session is already `closed` or `failed` |
| `ERR-0013` | `410` | Session has expired |
| `ERR-0014` | `404` | Game not found for given `gid` |
| `ERR-0015` | `503` | Game is inactive or in `maintenanceMode` |
| `ERR-0016` | `500` | Game `launchUrl` is missing or invalid |

---

## 6. Environment Variables & Running Locally

### `operations/.env`
```env
PORT=3000
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/operations?retryWrites=true&w=majority
BACKEND_API_URL=http://localhost:5001/api/v1
INTERNAL_SERVICE_KEY=
SESSION_TTL_SECONDS=3600
GAME_LAUNCH_BASE_URL=
DEFAULT_PROVIDER_CODE=gamotech
DEFAULT_PROVIDER_NAME=Gamotech
```

### Start Both Services
```bash
# Terminal 1 — Admin/Catalog Backend (port 5001)
cd backend && npm start

# Terminal 2 — Operations Microservice (port 3000)
cd operations && npm run dev
```

### Quick Test Examples
```bash
# 1. Health check
curl http://localhost:3000/health

# 2. Fetch game list (opType 1071)
curl -X POST http://localhost:3000/ALPHA-TEST \
  -H "Content-Type: application/json" \
  -H "Api-Key: <PRIVATE_API_KEY>" \
  -d '{"opType":1071}'

# 3. Create player session (opType 1050)
curl -X POST http://localhost:3000/ALPHA-TEST \
  -H "Content-Type: application/json" \
  -H "Api-Key: <PRIVATE_API_KEY>" \
  -d '{
    "opType": "1050",
    "username": "PlayerOne",
    "user_id": "6aa443ed49f8b71e14bf1334",
    "md5": "<md5(user_id + PRIVATE_API_KEY)>",
    "currency": "INR",
    "close_url": "https://www.aakda.in/games",
    "callback_url": "https://api.aakda.in/api/game/callback"
  }'

# 4. Launch game (inspect 302 Location header)
curl -i "http://localhost:3000/ALPHA-TEST/launch/1234/<SESSION_TOKEN>?extsess=external_token&lang=en"
```
