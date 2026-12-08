# Game Developer Integration Guide

This guide explains how a **game client (frontend)** and **game server (backend/engine)** integrate with the Gamotech `operations` microservice to handle player launch, balance display, bets, wins, free spins, bonuses, refunds, late payouts, and exit navigation.

---

## 1. Responsibility Boundaries

Never expose internal keys or call wallet endpoints directly from the player's browser. Split responsibilities strictly between the **Game Client** and **Game Server**:

```mermaid
flowchart LR
    Browser["Player Browser\n(Game Client UI)"] -->|"1. Redirected from\nGET /:partner_code/launch/:gid/:token"| GameClient["Game Client\nReads URL params (token, lang, close_url)"]
    GameClient <-->|"2. WebSocket / HTTPS\n(token + spin actions)"| GameServer["Game Backend / RNG Engine"]
    GameServer -->|"3. POST /api/v1/wallet/balance\nPOST /api/v1/wallet/credit-transfer\n(X-Internal-Key)"| Ops["Operations Microservice (:3000)"]
    Ops -->|"4. opType 2051 / 2052\n(Api-Key + extsess)"| Operator["Operator Callback URL"]
```

- **Game Client (Browser):**
  - Reads launch query parameters (`token`, `lang`, `currency`, `username`, `close_url`, etc.).
  - Authenticates to **your Game Server** using `token`.
  - Renders the balance returned by your Game Server and redirects to `close_url` on exit.
  - **Never** calls `operations` or the operator's `callback_url` directly.
- **Game Server (Backend/Engine):**
  - Calls `operations` server-to-server (`POST /api/v1/wallet/balance` and `POST /api/v1/wallet/credit-transfer`).
  - Runs RNG/game logic, manages round state, generates unique `tranid` / `roundid` values, handles retries/refunds, and pushes authoritative balance updates to the Game Client.
- **Operations Microservice (`operations`):**
  - Owns operator lookup, `Api-Key` signing, `extsess` propagation, domain whitelisting, session lifecycle validation, and `SessionEvent` auditing. Your game does **not** need operator secrets or callback URLs.

---

## 2. Game Registration Requirements (Admin Panel)

Before launching a game, ensure it is configured in the Admin Panel (**Games → Add/Edit Game**):

| Field | Requirement | Used By |
| --- | --- | --- |
| `code` (or `metadata.gid`) | Unique game identifier (numeric e.g. `1001` or code e.g. `TEENPATTI`) | Returned as `id` in `opType: 1071` and passed as `:gid` on launch |
| `launchUrl` | Valid `https://` URL of your Game Client | Target of `302` redirect from `GET /:partner_code/launch/:gid/:token` |
| `status` | Must be `ACTIVE` | Inactive games are hidden from `1071` and rejected (`503 ERR-0015`) on launch |
| `maintenanceMode` | Must be `false` | Maintenance games are excluded from `1071` and rejected (`503 ERR-0015`) |
| `thumbnail` | Public image URL | Returned as `media` in `opType: 1071` |
| `supportedCurrencies` | ISO 3-letter codes (e.g. `["INR","USD"]`) | Intersected with operator's `allowed_currencies` |
| `metadata.device` | Optional `["desktop","mobile"]` | Returned as `device` in `opType: 1071` (defaults to both) |

---

## 3. Step 1 — Receiving the Player Launch (Game Boot)

When an operator redirects a player to `GET /:partner_code/launch/:gid/:token?extsess=...&lang=...`, `operations` validates the session, marks it `active`, records `game_opened`, and issues an **HTTP 302 redirect** to your `game.launchUrl` with these query parameters attached:

| Query Param | Always Present | Description |
| --- | --- | --- |
| `token` | Yes | Unique session token — pass this to your Game Server on boot |
| `partner_code` | Yes | Uppercase operator code (e.g. `ALPHA-TEST`) |
| `gid` | Yes | Game ID used to open this game |
| `game_code` | Yes | Game `code` from catalog |
| `username` | Yes | Player display name |
| `user_id` | If provided on `1050` | Operator's player ID |
| `currency` | If provided on `1050` | 3-letter ISO currency code (e.g. `INR`, `EUR`) — format amounts/chips accordingly |
| `lang` | If provided on launch or `1050` | Lowercase language code (e.g. `en`, `it`) — load matching localization |
| `extsess` | If provided on launch | External session reference (`operations` already stores it and forwards it on `2051`/`2052`) |
| `close_url` | If provided on `1050` | Destination URL for the game's Home / Exit button |

### Game Client Boot Example
```javascript
const params = new URLSearchParams(window.location.search)

const launchContext = {
  token: params.get('token'),
  partnerCode: params.get('partner_code'),
  gid: params.get('gid'),
  gameCode: params.get('game_code'),
  username: params.get('username'),
  userId: params.get('user_id'),
  currency: params.get('currency') || 'INR',
  lang: params.get('lang') || 'en',
  closeUrl: params.get('close_url'),
}

if (!launchContext.token) {
  showFatalError('Missing session token. Please relaunch from the lobby.')
} else {
  // Send token to YOUR game backend (never call operations directly from browser)
  connectToGameServer(launchContext)
}
```

> **Important:** Never persist `token` in `localStorage` for reuse across sessions. Every launch redirect delivers a fresh token.

---

## 4. Step 2 — Fetching Initial Balance (`opType: 2051`)

Before the player's first spin/bet, your **Game Server** fetches the authoritative balance from `operations`.

### Game Server → Operations Request
```http
POST <OPERATIONS_BASE_URL>/api/v1/wallet/balance HTTP/1.1
Content-Type: application/json
X-Internal-Key: <INTERNAL_SERVICE_KEY>

{
  "token": "1e5e5ad8-a2b09164-b240b1f1-e1ef5c62",
  "partner_code": "ALPHA-TEST"
}
```
*(Note: `partner_code` is optional when `token` is provided; `X-Internal-Key` is required whenever `INTERNAL_SERVICE_KEY` is configured on `operations`.)*

### Operations Response
- **Success (`200`):**
  ```json
  { "status": true, "message": 52.75 }
  ```
- **Error (`4xx` / `5xx`):**
  ```json
  { "status": false, "message": "ERR-0013: Session has expired." }
  ```

### What Your Game Must Do
1. Wait for a `status: true` response before enabling the Spin/Bet button.
2. Display `message` (Float) formatted in the session's `currency`.
3. If `status: false`, block wagering and show an error modal with an Exit button pointing to `close_url`.

---

## 5. Step 3 — Running Game Rounds (`opType: 2052` Credit Transfer)

All real-money movements (bets, wins, free spins, bonuses, gambles, and refunds) go through `POST /api/v1/wallet/credit-transfer`, which forwards `opType: 2052` to the operator's `callback_url`.

### Game Server → Operations Request
```http
POST <OPERATIONS_BASE_URL>/api/v1/wallet/credit-transfer HTTP/1.1
Content-Type: application/json
X-Internal-Key: <INTERNAL_SERVICE_KEY>

{
  "token": "1e5e5ad8-a2b09164-b240b1f1-e1ef5c62",
  "partner_code": "ALPHA-TEST",
  "gid": 1001,
  "bet": 10,
  "win": 0,
  "game_type": "spin",
  "tranid": "1001-rnd8841-bet",
  "ttype": 1,
  "roundid": "rnd8841"
}
```

### Field Rules for Game Developers

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `token` | String | Yes* | Session token from launch (*or `partner_code` + `user_id` for post-close prize delivery) |
| `partner_code` | String | Optional | Recommended alongside `token`; required when settling without `token` |
| `user_id` | String | Optional | Required only when settling without `token` |
| `gid` | Int / String | Optional | Defaults to `session.gid` captured at launch |
| `bet` | Float (`>= 0`) | Yes | Wager amount to deduct (`0` for win-only / freespin / bonus payouts) |
| `win` | Float (`>= 0`) | Yes | Payout amount to credit (`0` for losing spin or initial debit leg) |
| `game_type` | String | Yes | One of: `bet`, `win`, `spin`, `freespin`, `bonus`, `gamble`, `gamble_collect`, `tip`, `commission`, `refund` |
| `tranid` | String | Yes | Globally unique transaction ID; reuse the **exact same `tranid`** on retries |
| `ttype` | Int | Optional | `1` = normal play (default), `2` = refund (auto-defaulted to `2` when `game_type === "refund"`) |
| `roundid` | String | Recommended | Shared across every transfer belonging to the same game round |

### Two Supported Round Patterns

#### Pattern A — Single-Call Atomic Round (Slots / Instant RNG Games)
Compute the RNG outcome on the Game Server, then settle both `bet` and `win` in one transfer:

```mermaid
sequenceDiagram
    participant Client as Game Client
    participant Engine as Game Server
    participant Ops as Operations (:3000)

    Client->>Engine: Spin (bet = 10)
    Note over Engine: Evaluate RNG -> win = 25<br/>Generate roundid & tranid
    Engine->>Ops: POST /api/v1/wallet/credit-transfer<br/>{ bet: 10, win: 25, game_type: "spin", ttype: 1, tranid, roundid }
    Ops-->>Engine: 200 { status: true, message: 67.75 }
    Engine-->>Client: Spin result + balance = 67.75
```

- **Important:** Do **not** reveal the spin outcome to the player until `credit-transfer` returns `status: true`. If the operator declines (e.g., insufficient balance), reject the spin cleanly!

#### Pattern B — Multi-Step Round (Card Tables, Crash, Live, Bonus/Gamble Features)
Use separate transfers sharing the same `roundid`, each with its own unique `tranid`:

```mermaid
sequenceDiagram
    participant Client as Game Client
    participant Engine as Game Server
    participant Ops as Operations (:3000)

    Client->>Engine: Place Bet (10)
    Engine->>Ops: credit-transfer { bet: 10, win: 0, game_type: "spin", tranid: "r1-bet", roundid: "r1" }
    Ops-->>Engine: 200 { status: true, message: 42.75 }
    Engine-->>Client: Bet accepted, balance = 42.75

    Note over Client,Engine: Player triggers Bonus / Gamble / Round finishes (win = 35)
    Engine->>Ops: credit-transfer { bet: 0, win: 35, game_type: "bonus", tranid: "r1-win", roundid: "r1" }
    Ops-->>Engine: 200 { status: true, message: 77.75 }
    Engine-->>Client: Payout awarded, balance = 77.75
```

### When to Use Each `game_type`

| Scenario | `bet` | `win` | `game_type` | `ttype` |
| --- | --- | --- | --- | --- |
| Match / table wager debit | `> 0` | `0` | `"bet"` | `1` |
| Match / table win settlement | `0` | `> 0` | `"win"` | `1` |
| Normal paid spin (loss) | `> 0` | `0` | `"spin"` | `1` |
| Normal paid spin (win, atomic) | `> 0` | `> 0` | `"spin"` | `1` |
| Two-step round settlement (win) | `0` | `> 0` | `"spin"` | `1` |
| Free spin round | `0` | `>= 0` | `"freespin"` | `1` |
| Bonus feature payout | `0` | `>= 0` | `"bonus"` | `1` |
| Gamble / double-up attempt | `>= 0` | `>= 0` | `"gamble"` | `1` |
| Collecting gamble winnings | `0` | `> 0` | `"gamble_collect"` | `1` |
| Player tip / dealer gratuity | `> 0` | `0` | `"tip"` | `1` |
| Table game rake / commission | `> 0` | `0` | `"commission"` | `1` |
| Cancelling / rolling back a bet | `<original_bet>` | `0` | `"refund"` | `2` |

---

## 6. Step 4 — Handling Refunds, Retries & Late Payouts

### Round State Machine (Recommended on Game Server)

```mermaid
stateDiagram-v2
    [*] --> BET_PENDING: Player requests bet
    BET_PENDING --> BET_CONFIRMED: 2052 returns status true
    BET_PENDING --> REJECTED: Operator returns 4xx (insufficient funds)
    BET_PENDING --> REFUND_REQUIRED: Network timeout / 502 (uncertain debit)
    BET_CONFIRMED --> SETTLED: Win = 0 or Win 2052 returns status true
    BET_CONFIRMED --> REFUND_REQUIRED: Engine crash before outcome
    BET_CONFIRMED --> RETRY_PAYOUT: Win 2052 timeout / 502
    RETRY_PAYOUT --> SETTLED: Retry with SAME tranid succeeds
    REFUND_REQUIRED --> REFUNDED: 2052 (game_type "refund", ttype 2) succeeds
```

### Mandatory Idempotency & Retry Rules
1. **Persist every transaction before calling `operations`:** Record `{ roundid, tranid, bet, win, game_type, ttype, state }` in your game database *before* sending the HTTP call.
2. **Never regenerate `tranid` on retry:** If a `credit-transfer` times out (`502 ERR-0020`), retry with exponential backoff using the **exact same `tranid`**.
3. **Refund aborted rounds:** If a debit (`bet > 0, win: 0`) succeeded and the round cannot finish (engine crash, cancelled table, invalid state), issue a refund transfer:
   ```json
   {
     "token": "1e5e5ad8-a2b09164-b240b1f1-e1ef5c62",
     "gid": 1001,
     "bet": 10,
     "win": 0,
     "game_type": "refund",
     "ttype": 2,
     "tranid": "1001-rnd8841-refund",
     "roundid": "rnd8841"
   }
   ```
4. **Post-close / post-expiry prize delivery:** For asynchronous games (Lottery, Virtual Sports, tournaments, or players who disconnect mid-round), `operations` **allows `win > 0` and `refund` (`ttype: 2`) transfers even if the session is `closed` or `expired`**. You can settle using `token`, or using `{ partner_code, user_id }` if only the player identity is stored. Brand-new normal bets (`bet > 0, win: 0, ttype: 1`) on closed/expired sessions are rejected.

---

## 7. Step 5 — Reusable Game Server Wallet Client (Node.js)

```javascript
const OPS_URL = process.env.OPERATIONS_API_URL || 'http://localhost:3000'
const INTERNAL_KEY = process.env.INTERNAL_SERVICE_KEY || ''

async function callOperations(path, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (INTERNAL_KEY) headers['X-Internal-Key'] = INTERNAL_KEY

  const res = await fetch(`${OPS_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  })

  const data = await res.json().catch(() => ({
    status: false,
    message: 'ERR-0000: Generic error.',
  }))

  return { httpStatus: res.status, ...data }
}

// 1. Fetch balance before first spin (opType 2051)
export const fetchPlayerBalance = ({ token, partnerCode }) =>
  callOperations('/api/v1/wallet/balance', {
    token,
    partner_code: partnerCode,
  })

// 2. Transfer bet/win/refund (opType 2052)
export const submitCreditTransfer = ({
  token,
  partnerCode,
  userId,
  gid,
  bet,
  win,
  gameType,
  tranId,
  ttype,
  roundId,
}) =>
  callOperations('/api/v1/wallet/credit-transfer', {
    token,
    partner_code: partnerCode,
    user_id: userId,
    gid,
    bet,
    win,
    game_type: gameType,
    tranid: tranId,
    ttype: ttype ?? (gameType === 'refund' ? 2 : 1),
    roundid: roundId,
  })
```

---

## 8. Step 6 — Error Handling & Exit Flow

### How the Game Should React to Errors

| Error / HTTP | Cause | Required Game Action |
| --- | --- | --- |
| `400` with operator message | Business refusal (e.g. insufficient funds) | Do not spin/deal; show localized message; keep session open |
| `401 ERR-0004` | Bad `X-Internal-Key` | Server config alert — fix `INTERNAL_SERVICE_KEY` |
| `403 ERR-0002` | Operator inactive/suspended | Halt play; show maintenance/unavailable message |
| `404 ERR-0011` / `403 ERR-0012` / `410 ERR-0013` | Invalid, closed, or expired session | Stop gameplay; display "Session expired" with Exit button to `close_url` |
| `502 ERR-0020` / `ERR-0021` / `ERR-0022` | Operator callback timeout or malformed response | Retry payouts/refunds with same `tranid`; cancel unconfirmed bets cleanly |
| `500 ERR-0000` | Unexpected operations error | Log correlation details (`token`, `roundid`, `tranid`), halt pending spin |

### Exit / Lobby Redirect (`close_url`)
```javascript
function exitToLobby(closeUrl) {
  if (!closeUrl) {
    window.close()
    return
  }
  try {
    // Handles both top-level window and iframe embedding
    if (window.top && window.top !== window) {
      window.top.location.href = closeUrl
    } else {
      window.location.href = closeUrl
    }
  } catch {
    window.location.href = closeUrl
  }
}
```

---

## 9. Pre-Production Game Integration Checklist

- [ ] Game reads `token`, `currency`, `lang`, `close_url` from launch URL and handles missing optional params gracefully.
- [ ] All calls to `/api/v1/wallet/balance` and `/api/v1/wallet/credit-transfer` originate exclusively from the Game Server (never the browser).
- [ ] Initial balance (`2051`) is fetched and displayed before allowing the first bet.
- [ ] Displayed balance is always overwritten with the authoritative `message` float returned by `2051` and `2052`.
- [ ] Every transfer generates a unique `tranid`, shares `roundid` per round, and reuses the exact `tranid` on retries.
- [ ] Spin outcomes are withheld until debit confirmation (`status: true`).
- [ ] Refund path (`game_type: "refund"`, `ttype: 2`) is tested for aborted/failed rounds.
- [ ] Late payout handling (`win > 0` after session close) is verified for async/disconnect scenarios.
- [ ] Exit button navigates cleanly to `close_url`.
