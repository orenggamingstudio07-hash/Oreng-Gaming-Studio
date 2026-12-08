export const DOCS_VERSION = 'v1.0.0'

const rawOperationsUrl =
  import.meta.env.VITE_OPERATIONS_API_URL ||
  import.meta.env.VITE_OPA_API_URL ||
  'https://operations.dpbossking.com'

export const OPERATIONS_BASE_URL = rawOperationsUrl
  .trim()
  .replace(/\/api\/v1\/?$/i, '')
  .replace(/\/+$/, '')

export const OPERATIONS_HOST = (() => {
  try {
    return new URL(OPERATIONS_BASE_URL).host
  } catch {
    return 'operations.dpbossking.com'
  }
})()

export const DOCS_NAV = [
  {
    type: 'single',
    slug: 'changelog',
    label: 'Changelog',
  },
  {
    type: 'group',
    number: '1',
    title: 'API Information',
    items: [
      { slug: 'introduction', number: '1.1', label: 'Introduction' },
      { slug: 'security', number: '1.2', label: 'Security' },
      { slug: 'description', number: '1.3', label: 'Description' },
    ],
  },
  {
    type: 'group',
    number: '2',
    title: 'API Operations',
    items: [
      { slug: 'create-token', number: '2.1', label: 'Create Token' },
      { slug: 'launch', number: '2.2', label: 'Launch' },
      { slug: 'providers-list', number: '2.3', label: 'Providers List' },
      { slug: 'games-list', number: '2.4', label: 'Games List' },
    ],
  },
  {
    type: 'group',
    number: '3',
    title: 'Seamless Operations',
    items: [
      { slug: 'balance', number: '3.1', label: 'Balance' },
      { slug: 'credit-transfer', number: '3.2', label: 'Credit Transfer' },
    ],
  },
  {
    type: 'group',
    number: '4',
    title: 'Game Developer Guide',
    items: [
      { slug: 'game-boot', number: '4.1', label: 'Launch & Boot' },
      { slug: 'game-rounds', number: '4.2', label: 'Balance & Rounds' },
      { slug: 'game-recovery', number: '4.3', label: 'Refunds & Close' },
    ],
  },
]

export const ALL_DOC_SLUGS = DOCS_NAV.flatMap((entry) =>
  entry.type === 'single'
    ? [{ slug: entry.slug, label: entry.label, section: 'General' }]
    : entry.items.map((item) => ({
        slug: item.slug,
        label: `${item.number} ${item.label}`,
        section: entry.title,
      }))
)

export const DOCS_PAGES = {
  changelog: {
    groupTitle: 'Changelog',
    subtitle: 'Release History',
    intro: 'Summary of Games Services API releases and protocol updates.',
    blocks: [
      {
        type: 'table',
        caption: 'Version history',
        columns: [
          { key: 'version', label: 'Version' },
          { key: 'date', label: 'Date' },
          { key: 'changes', label: 'Changes' },
        ],
        rows: [
          {
            version: 'v1.0.0',
            date: '2026-11-26',
            changes:
              'Initial operations microservice release: Create Token (1050), Game Launch redirect, Providers List (1070), Games List (1071), and Seamless callback spec (2051, 2052).',
          },
        ],
      },
    ],
  },

  introduction: {
    groupTitle: 'API Information',
    subtitle: 'Introduction',
    intro:
      'The Gamotech Games Services API lets partner platforms list active games, authenticate players, and launch game sessions via a single JSON-over-HTTP endpoint and a player redirect URL.',
    blocks: [
      {
        type: 'table',
        caption: 'Service endpoints',
        columns: [
          { key: 'name', label: 'Service' },
          { key: 'endpoint', label: 'Endpoint' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'Operations API',
            endpoint: `POST ${OPERATIONS_BASE_URL}/:partner_code`,
            description:
              'JSON operations dispatched by opType (1050 Create Token, 1070 Providers List, 1071 Games List).',
          },
          {
            name: 'Game Launcher',
            endpoint: `GET ${OPERATIONS_BASE_URL}/:partner_code/launch/:gid/:token`,
            description:
              'Browser redirect endpoint that activates the player session and redirects to the game.',
          },
          {
            name: 'Health Check',
            endpoint: `GET ${OPERATIONS_BASE_URL}/health`,
            description: 'Returns service liveness status.',
          },
        ],
      },
      {
        type: 'table',
        caption: 'Integration flow',
        columns: [
          { key: 'step', label: 'Step' },
          { key: 'operation', label: 'Operation' },
          { key: 'description', label: 'Summary' },
        ],
        rows: [
          {
            step: '1',
            operation: 'opType 1071',
            description: 'Fetch active games and store each game id (gid) for your lobby.',
          },
          {
            step: '2',
            operation: 'opType 1050',
            description: 'Create a player session and receive a unique session token.',
          },
          {
            step: '3',
            operation: 'GET /launch/:gid/:token',
            description: 'Redirect the player browser to launch the selected game.',
          },
          {
            step: '4',
            operation: 'opType 2051 / 2052',
            description: 'Respond to seamless wallet balance and credit transfer callbacks.',
          },
        ],
      },
    ],
  },

  security: {
    groupTitle: 'API Information',
    subtitle: 'Security',
    intro:
      'Every request to POST /:partner_code is authenticated by partner code, operator status, IP whitelist, Api-Key header, and (for player login) an MD5 signature.',
    blocks: [
      {
        type: 'table',
        caption: 'Authentication controls',
        columns: [
          { key: 'control', label: 'Control' },
          { key: 'mandatory', label: 'Mandatory' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            control: 'Api-Key header',
            mandatory: 'YES',
            description:
              'Must match the operator private_api_key (verified with timing-safe comparison).',
          },
          {
            control: 'md5 body field',
            mandatory: 'YES',
            description:
              'Required on Create Token (1050). Computed as md5((user_id || username) + PRIVATE_API_KEY).',
          },
          {
            control: 'IP Whitelist',
            mandatory: 'NO',
            description:
              'When configured on the operator, only matching IPv4/IPv6 addresses or IPv4 CIDRs are accepted.',
          },
          {
            control: 'Callback Domains',
            mandatory: 'NO',
            description:
              'When configured on the operator, callback_url hostname must match an allowed domain.',
          },
        ],
      },
      {
        type: 'code',
        label: 'MD5 signature generation (Node.js):',
        copyLabel: 'Copy MD5 signing snippet',
        kind: 'plain',
        content: `const crypto = require("crypto");

const identifier = user_id || username;
const md5 = crypto
  .createHash("md5")
  .update(identifier + process.env.PRIVATE_API_KEY)
  .digest("hex");`,
      },
    ],
  },

  description: {
    groupTitle: 'API Information',
    subtitle: 'Description',
    intro:
      'All POST operations accept UTF-8 JSON and return a consistent { status, message } JSON response envelope.',
    blocks: [
      {
        type: 'code',
        label: 'Success response format:',
        copyLabel: 'Copy success envelope example',
        kind: 'json',
        content: '{"status":true,"message":"<token_or_payload>"}',
      },
      {
        type: 'code',
        label: 'Error response format:',
        copyLabel: 'Copy error envelope example',
        kind: 'json',
        content: '{"status":false,"message":"ERR-0000: Generic error."}',
      },
      {
        type: 'table',
        caption: 'Error codes',
        columns: [
          { key: 'code', label: 'Code' },
          { key: 'http', label: 'HTTP' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          { code: 'ERR-0000', http: '400 / 500', description: 'Generic error or malformed JSON body.' },
          { code: 'ERR-0001', http: '400 / 404', description: 'Invalid or unknown partner_code.' },
          { code: 'ERR-0002', http: '403', description: 'Operator account is not active.' },
          { code: 'ERR-0003', http: '403', description: 'Client IP address is not whitelisted.' },
          { code: 'ERR-0004', http: '401', description: 'Invalid or missing Api-Key header.' },
          { code: 'ERR-0005', http: '400', description: 'Missing required parameters or unsupported opType.' },
          { code: 'ERR-0006', http: '401', description: 'Invalid MD5 signature.' },
          { code: 'ERR-0007', http: '400', description: 'Invalid 3-char ISO currency or currency not allowed.' },
          { code: 'ERR-0008', http: '400', description: 'Invalid close_url or callback_url.' },
          { code: 'ERR-0009', http: '403', description: 'Callback domain is not allowed.' },
          { code: 'ERR-0010', http: '409', description: 'Session token already exists (must be unique).' },
          { code: 'ERR-0011', http: '404', description: 'Invalid session token on launch.' },
          { code: 'ERR-0012', http: '403', description: 'Session is closed or failed.' },
          { code: 'ERR-0013', http: '410', description: 'Session has expired.' },
          { code: 'ERR-0014', http: '404', description: 'Game not found for gid.' },
          { code: 'ERR-0015', http: '503', description: 'Game is inactive or in maintenance mode.' },
          { code: 'ERR-0016', http: '500', description: 'Game launchUrl is not configured.' },
        ],
      },
    ],
  },

  'create-token': {
    groupTitle: 'API Operations',
    subtitle: 'Create Token',
    intro:
      'Creates a new player session and returns a unique session token to use with the Launch URL.',
    blocks: [
      {
        type: 'table',
        caption: 'Message structure',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'mandatory', label: 'Mandatory' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'opType',
            type: 'Int',
            mandatory: 'YES',
            description: 'Operation type for this message. Fixed to 1050',
            highlight: '1050',
          },
          {
            name: 'user_id',
            type: 'String',
            mandatory: 'NO',
            description: 'Unique player identifier in your platform.',
          },
          {
            name: 'username',
            type: 'String',
            mandatory: 'YES',
            description: 'Player display name / username.',
          },
          {
            name: 'md5',
            type: 'String',
            mandatory: 'YES',
            description:
              'Generated from the account platform: md5((user_id || username) + PRIVATE_API_KEY).',
          },
          {
            name: 'currency',
            type: 'String',
            mandatory: 'NO',
            description: 'ISO code 3 chars of currency (e.g. INR, EUR, USD).',
          },
          {
            name: 'token',
            type: 'String',
            mandatory: 'NO',
            description:
              'Unique session token. You can pass your own unique token, or omit it so the system generates one.',
          },
          {
            name: 'close_url',
            type: 'String',
            mandatory: 'NO',
            description: 'Example: https://example.com/lobby',
          },
          {
            name: 'callback_url',
            type: 'String',
            mandatory: 'NO',
            description: 'Wallet callback URL. Validated against allowed_callback_domains when set.',
          },
          {
            name: 'lang',
            type: 'String',
            mandatory: 'NO',
            description: 'Example: en, es, it, de, ro, etc...',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a real example of a login request:',
        copyLabel: 'Copy Create Token HTTP request',
        kind: 'http',
        content: `POST /partner_code HTTP/1.1
Content-Type: application/json; charset=utf-8
Api-Key: PRIVATE_API_KEY
Host: ${OPERATIONS_HOST}

{"opType":"1050","username":"playername","user_id":"784401454","md5":"6698885435b67ca9d5f05c5ebe52a0d9","currency":"INR","close_url":"https://platform/games/close","callback_url":"https://api.platform/api/game/callback"}`,
      },
      {
        type: 'code',
        label: 'This is an example response:',
        copyLabel: 'Copy Create Token success response',
        kind: 'json',
        content: '{"status":true,"message":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62"}',
      },
      {
        type: 'code',
        label: 'This is an error response:',
        copyLabel: 'Copy Create Token error response',
        kind: 'json',
        content: '{"status":false,"message":"ERR-0000: Generic error."}',
      },
    ],
  },

  launch: {
    groupTitle: 'API Operations',
    subtitle: 'Launch',
    intro: 'To open games, redirect the player browser to:',
    highlightLine: `${OPERATIONS_BASE_URL}/[:partner_code]/launch/[:gid]/[:token]`,
    blocks: [
      {
        type: 'table',
        caption: 'With these parameters',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'mandatory', label: 'Mandatory' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'partner_code',
            type: 'Path parameter',
            mandatory: 'YES',
            description: 'Unique member identification code provided with the private key.',
          },
          {
            name: 'gid',
            type: 'Path parameter',
            mandatory: 'YES',
            description: 'Game ID received from the game list operation 1071.',
          },
          {
            name: 'token',
            type: 'Path parameter',
            mandatory: 'YES',
            description: 'Token retrieved from previous Create Token (1050) request.',
          },
          {
            name: 'extsess',
            type: 'Query parameter',
            mandatory: 'NO',
            description:
              'External session token. Persisted on the session and sent in operations 2051 and 2052.',
          },
          {
            name: 'lang',
            type: 'Query parameter',
            mandatory: 'NO',
            description: 'Example: en, es, it, de, ro, etc...',
          },
        ],
      },
      {
        type: 'code',
        label: 'Example:',
        copyLabel: 'Copy basic launch URL example',
        kind: 'plain',
        content: `${OPERATIONS_BASE_URL}/alpha-test/launch/1234/1e5e5ad8-a2b09164-b240b1f1-e1ef5c62`,
      },
      {
        type: 'code',
        label: 'Example query params:',
        copyLabel: 'Copy launch URL with query params',
        kind: 'plain',
        content: `${OPERATIONS_BASE_URL}/alpha-test/launch/1234/1e5e5ad8-a2b09164-b240b1f1-e1ef5c62?extsess=external_token&lang=it`,
      },
      {
        type: 'code',
        label: 'Error response (when token or game is invalid):',
        copyLabel: 'Copy launch error response',
        kind: 'json',
        content: '{"status":false,"message":"ERR-0011: Invalid session token."}',
      },
    ],
  },

  'providers-list': {
    groupTitle: 'API Operations',
    subtitle: 'Providers List',
    intro: 'Calling this service, you can retrieve the updated list of enabled providers (brands).',
    blocks: [
      {
        type: 'table',
        caption: 'Message structure',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'mandatory', label: 'Mandatory' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'opType',
            type: 'Int',
            mandatory: 'YES',
            description: 'Operation type for this message. Fixed to 1070',
            highlight: '1070',
          },
          {
            name: 'currency',
            type: 'String',
            mandatory: 'NO',
            description: 'ISO code 3 chars of currency',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a real example of a request:',
        copyLabel: 'Copy Providers List HTTP request',
        kind: 'http',
        content: `POST /partner_code HTTP/1.1
Content-Type: application/json; charset=utf-8
Api-Key: PRIVATE_API_KEY
Host: ${OPERATIONS_HOST}

{"opType":1070}`,
      },
      {
        type: 'code',
        label: 'This is a sample providers list response:',
        copyLabel: 'Copy Providers List sample response',
        kind: 'json',
        content:
          '{"status":true,"message":[{"id":1,"code":"gamotech","image":"","name":"Gamotech"},{"id":2,"code":"apollo","image":"/media/images/providers/apollo.png","name":"ApolloGames"}]}',
      },
      {
        type: 'table',
        caption: 'Message is an array with elements with these properties',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          { name: 'id', type: 'Int', description: 'Sequential provider id' },
          { name: 'code', type: 'String', description: 'Unique identifier code of provider' },
          { name: 'image', type: 'String', description: 'Provider logo URL' },
          { name: 'name', type: 'String', description: 'Display name of provider' },
        ],
      },
      {
        type: 'code',
        label: 'This is an error response:',
        copyLabel: 'Copy Providers List error response',
        kind: 'json',
        content: '{"status":false,"message":"ERR-0000: Generic error."}',
      },
    ],
  },

  'games-list': {
    groupTitle: 'API Operations',
    subtitle: 'Games List',
    intro:
      'Calling this service, you can retrieve the updated list of active games available for your operator account.',
    blocks: [
      {
        type: 'table',
        caption: 'Message structure',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'mandatory', label: 'Mandatory' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'opType',
            type: 'Int',
            mandatory: 'YES',
            description: 'Operation type for this message. Fixed to 1071',
            highlight: '1071',
          },
          {
            name: 'currency',
            type: 'String',
            mandatory: 'NO',
            description: 'ISO code 3 chars of currency',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a real example of a request:',
        copyLabel: 'Copy Games List HTTP request',
        kind: 'http',
        content: `POST /partner_code HTTP/1.1
Content-Type: application/json; charset=utf-8
Api-Key: PRIVATE_API_KEY
Host: ${OPERATIONS_HOST}

{"opType":1071}`,
      },
      {
        type: 'code',
        label: 'This is a sample game list response:',
        copyLabel: 'Copy Games List sample response',
        kind: 'json',
        content:
          '{"status":true,"message":[{"id":1234,"name":"Teen Patti","media":"https://cdn.example.com/teen-patti.png","provider":"gamotech","device":["desktop","mobile"],"currencies":["INR","USD"]}]}',
      },
      {
        type: 'table',
        caption: 'Message is an array with elements with these properties',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          { name: 'id', type: 'Int / String', description: 'Id of game (pass as gid in Launch)' },
          { name: 'name', type: 'String', description: 'Name of game' },
          { name: 'media', type: 'String', description: 'Url of thumbnail' },
          { name: 'provider', type: 'String', description: 'Identifier code of provider' },
          { name: 'device', type: 'Array', description: '["desktop", "mobile"]' },
          { name: 'currencies', type: 'Array', description: '["INR", "USD", "EUR", ...]' },
        ],
      },
      {
        type: 'code',
        label: 'This is an error response:',
        copyLabel: 'Copy Games List error response',
        kind: 'json',
        content: '{"status":false,"message":"ERR-0000: Generic error."}',
      },
    ],
  },

  balance: {
    groupTitle: 'Seamless Operations',
    subtitle: 'Balance',
    intro:
      'Through this message, the game requires the current balance of a user to display it before the first spin. JSON is sent to your operator callback endpoint in the request body using a POST request.',
    blocks: [
      {
        type: 'table',
        caption: 'Message structure',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'opType',
            type: 'Int',
            description: 'Operation type for this message. Fixed to 2051',
            highlight: '2051',
          },
          {
            name: 'token',
            type: 'String',
            description: 'Token retrieved from previous LOGIN request',
          },
          {
            name: 'user_id',
            type: 'String',
            description: 'User ID received in operation 1050',
          },
          {
            name: 'extsess',
            type: '?String',
            description: 'It will be sent if the parameter has been sent via the launcher.',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a real example of a user balance request:',
        copyLabel: 'Copy Balance callback request',
        kind: 'http',
        content: `POST /your-endpoint HTTP/1.1
Content-Type: application/json; charset=utf-8
Api-Key: PRIVATE_API_KEY

{"opType":2051,"token":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62","user_id":"12345","extsess":"external_session"}`,
      },
      {
        type: 'table',
        caption: 'A user balance response has 2 properties',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'status',
            type: 'Boolean',
            description: 'true when balance lookup succeeds, false on error',
          },
          {
            name: 'message',
            type: 'Float',
            description: 'Current balance of player',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a sample response JSON:',
        copyLabel: 'Copy Balance sample response',
        kind: 'json',
        content: '{"status":true,"message":52.75}',
      },
      {
        type: 'code',
        label: 'This is an error response:',
        copyLabel: 'Copy Balance error response',
        kind: 'json',
        content: '{"status":false,"message":"Error message."}',
      },
    ],
  },

  'credit-transfer': {
    groupTitle: 'Seamless Operations',
    subtitle: 'Credit Transfer',
    intro:
      "Through this message, the game requires authorization for an amount to be transferred. You'll receive bet and win in different fields, so you can give/remove the net amount to/from the player. JSON is sent to your operator callback endpoint in the body of the message using a POST request.",
    blocks: [
      {
        type: 'table',
        caption: 'Message structure',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'opType',
            type: 'Int',
            description: 'Operation type for this message. Fixed to 2052',
            highlight: '2052',
          },
          {
            name: 'token',
            type: 'String',
            description: 'Token retrieved from previous LOGIN request',
          },
          {
            name: 'user_id',
            type: 'String',
            description: 'User ID received in operation 1050',
          },
          {
            name: 'bet',
            type: 'Float',
            description: 'Amount of bet',
          },
          {
            name: 'win',
            type: 'Float',
            description: 'Amount of win',
          },
          {
            name: 'gid',
            type: 'Int',
            description: 'Game ID',
          },
          {
            name: 'game_type',
            type: 'String',
            description:
              'Type of transaction, can be: bet, win, spin, freespin, bonus, gamble, gamble_collect, tip, commission, refund',
          },
          {
            name: 'tranid',
            type: 'String',
            description: 'Unique identifier of the transaction',
          },
          {
            name: 'ttype',
            type: 'Int',
            description:
              'Type of transaction. It can have two types of values: 1 normal play, 2 refund',
          },
          {
            name: 'roundid',
            type: '?String',
            description: 'Unique ID of the round (optional; sent if provided).',
          },
          {
            name: 'extsess',
            type: '?String',
            description:
              'It will be sent if the parameter has been sent via the launcher.',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a real example of a credit transfer request:',
        copyLabel: 'Copy Credit Transfer callback request',
        kind: 'http',
        content: `POST /your-endpoint HTTP/1.1
Content-Type: application/json; charset=utf-8
Api-Key: PRIVATE_API_KEY

{"opType":2052,"token":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62","user_id":"12345","bet":0.1,"win":0,"tranid":"27421","ttype":1,"game_type":"spin","gid":1001,"roundid":"rnd8841","extsess":"external_session"}`,
      },
      {
        type: 'table',
        caption: 'A credit transfer response has 2 properties',
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Type' },
          { key: 'description', label: 'Description' },
        ],
        rows: [
          {
            name: 'status',
            type: 'Boolean',
            description: 'true when transfer succeeds, false on error',
          },
          {
            name: 'message',
            type: 'Float',
            description: 'Current balance of player',
          },
        ],
      },
      {
        type: 'code',
        label: 'This is a sample response JSON:',
        copyLabel: 'Copy Credit Transfer sample response',
        kind: 'json',
        content: '{"status":true,"message":52.75}',
      },
      {
        type: 'callout',
        title: 'Important:',
        text: 'Some games (Lottery, Virtual Sports, etc.) can send operation 2052 even after having closed the session, so we recommend leaving the communication open based on the token or user_id in order to deliver the prizes to the players.',
      },
      {
        type: 'code',
        label: 'This is an error response:',
        copyLabel: 'Copy Credit Transfer error response',
        kind: 'json',
        content: '{"status":false,"message":"Error message."}',
      },
    ],
  },

  'game-boot': {
    groupTitle: 'Game Developer Guide',
    subtitle: 'Launch & Boot',
    intro:
      'When a player launches a game, the operations service redirects the browser (HTTP 302) to your registered game launchUrl with session query parameters. Your game client reads these parameters and forwards the token to your game backend.',
    blocks: [
      {
        type: 'table',
        caption: 'Query parameters appended to game.launchUrl',
        columns: [
          { key: 'name', label: 'Parameter' },
          { key: 'mandatory', label: 'Always Sent' },
          { key: 'description', label: 'How the Game Uses It' },
        ],
        rows: [
          {
            name: 'token',
            mandatory: 'YES',
            description: 'Unique session token. Forward to your game backend for all wallet calls.',
          },
          {
            name: 'partner_code',
            mandatory: 'YES',
            description: 'Uppercase operator code (e.g. ALPHA-TEST).',
          },
          {
            name: 'gid',
            mandatory: 'YES',
            description: 'Game ID passed on launch (also sent in 2052 transfers).',
          },
          {
            name: 'game_code',
            mandatory: 'YES',
            description: 'Catalog game code.',
          },
          {
            name: 'username',
            mandatory: 'YES',
            description: 'Player display name for in-game HUD.',
          },
          {
            name: 'user_id',
            mandatory: 'NO',
            description: 'Operator player ID (sent if provided during 1050 login).',
          },
          {
            name: 'currency',
            mandatory: 'NO',
            description: '3-letter ISO currency code for formatting bets and balances.',
          },
          {
            name: 'lang',
            mandatory: 'NO',
            description: 'Lowercase language code (from launch ?lang or login) for UI localization.',
          },
          {
            name: 'extsess',
            mandatory: 'NO',
            description: 'External session reference (persisted by operations and sent on 2051/2052).',
          },
          {
            name: 'close_url',
            mandatory: 'NO',
            description: 'Lobby URL for the game Home / Exit button.',
          },
        ],
      },
      {
        type: 'callout',
        title: 'Security Rule:',
        text: 'Never call /api/v1/wallet/* directly from the browser. Only your game backend should call operations server-to-server using X-Internal-Key.',
      },
      {
        type: 'code',
        label: 'Game client boot snippet:',
        copyLabel: 'Copy game client boot snippet',
        kind: 'plain',
        content: `const params = new URLSearchParams(window.location.search);
const session = {
  token: params.get("token"),
  partnerCode: params.get("partner_code"),
  gid: params.get("gid"),
  currency: params.get("currency") || "INR",
  lang: params.get("lang") || "en",
  closeUrl: params.get("close_url")
};`,
      },
    ],
  },

  'game-rounds': {
    groupTitle: 'Game Developer Guide',
    subtitle: 'Balance & Rounds',
    intro:
      'Your game backend calls operations internal wallet endpoints for initial balance (2051) and every bet/win transfer (2052). Operations signs the outbound callback with the operator private_api_key and forwards extsess automatically.',
    blocks: [
      {
        type: 'table',
        caption: 'Internal endpoints called by the Game Backend',
        columns: [
          { key: 'name', label: 'Operation' },
          { key: 'endpoint', label: 'Endpoint' },
          { key: 'description', label: 'When to Call' },
        ],
        rows: [
          {
            name: 'Initial Balance (2051)',
            endpoint: `POST ${OPERATIONS_BASE_URL}/api/v1/wallet/balance`,
            description: 'On game boot before enabling the first spin/bet.',
          },
          {
            name: 'Credit Transfer (2052)',
            endpoint: `POST ${OPERATIONS_BASE_URL}/api/v1/wallet/credit-transfer`,
            description: 'For every bet, win, freespin, bonus, gamble, gamble_collect, tip, commission, or refund.',
          },
        ],
      },
      {
        type: 'code',
        label: '1. Game Backend fetches initial balance (triggers opType 2051):',
        copyLabel: 'Copy internal balance request',
        kind: 'http',
        content: `POST /api/v1/wallet/balance HTTP/1.1
Content-Type: application/json
X-Internal-Key: INTERNAL_SERVICE_KEY

{"token":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62","partner_code":"ALPHA-TEST"}`,
      },
      {
        type: 'code',
        label: '2. Game Backend settles a round (triggers opType 2052):',
        copyLabel: 'Copy internal credit transfer request',
        kind: 'http',
        content: `POST /api/v1/wallet/credit-transfer HTTP/1.1
Content-Type: application/json
X-Internal-Key: INTERNAL_SERVICE_KEY

{"token":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62","partner_code":"ALPHA-TEST","gid":1001,"bet":10,"win":25,"game_type":"spin","tranid":"1001-rnd8841-1","ttype":1,"roundid":"rnd8841"}`,
      },
      {
        type: 'table',
        caption: 'game_type mapping by round event',
        columns: [
          { key: 'name', label: 'game_type' },
          { key: 'type', label: 'ttype' },
          { key: 'description', label: 'Usage' },
        ],
        rows: [
          { name: 'bet', type: '1', description: 'Round wager or match entry-fee debit (bet: > 0, win: 0).' },
          { name: 'win', type: '1', description: 'Round payout or match win settlement (bet: 0, win: >= 0).' },
          { name: 'spin', type: '1', description: 'Standard paid spin or round bet / win settlement.' },
          { name: 'freespin', type: '1', description: 'Free spin round (bet: 0, win: >= 0).' },
          { name: 'bonus', type: '1', description: 'Bonus game or feature payout (bet: 0, win: >= 0).' },
          { name: 'gamble', type: '1', description: 'Gamble / double-up wager step.' },
          { name: 'gamble_collect', type: '1', description: 'Collecting gamble winnings (bet: 0, win: > 0).' },
          { name: 'tip', type: '1', description: 'Player tip / dealer gratuity (bet: > 0, win: 0).' },
          { name: 'commission', type: '1', description: 'Table game rake or commission deduction (bet: > 0, win: 0).' },
          { name: 'refund', type: '2', description: 'Reversing a bet for an aborted/crashed round.' },
        ],
      },
      {
        type: 'callout',
        title: 'Authoritative Balance:',
        text: 'Always update the player HUD with the returned Float message from 2051/2052 instead of calculating local balance deltas, and never reveal spin outcomes until credit-transfer returns status: true.',
      },
    ],
  },

  'game-recovery': {
    groupTitle: 'Game Developer Guide',
    subtitle: 'Refunds & Close',
    intro:
      'Games must handle idempotent retries, aborted-round refunds, late settlements after session closure, and clean lobby exits.',
    blocks: [
      {
        type: 'table',
        caption: 'Failure & recovery playbook',
        columns: [
          { key: 'name', label: 'Scenario' },
          { key: 'type', label: 'Code / Trigger' },
          { key: 'description', label: 'Required Game Action' },
        ],
        rows: [
          {
            name: 'Network timeout / 502',
            type: 'ERR-0020 / 0021',
            description: 'Retry with the exact same tranid. Never generate a new tranid on retry.',
          },
          {
            name: 'Aborted round after debit',
            type: 'Engine crash',
            description: 'Call /api/v1/wallet/credit-transfer with game_type: "refund", ttype: 2, and a unique refund tranid.',
          },
          {
            name: 'Late win after session close',
            type: 'Async game / disconnect',
            description: 'Send 2052 with win > 0 using token (or partner_code + user_id). Operations keeps wins/refunds open.',
          },
          {
            name: 'Session invalid or expired',
            type: 'ERR-0011 / 0012 / 0013',
            description: 'Halt wagering and prompt the player to return to close_url.',
          },
          {
            name: 'Operator business refusal',
            type: '400 status: false',
            description: 'Display error (e.g. insufficient balance) without mutating round state.',
          },
        ],
      },
      {
        type: 'code',
        label: 'Refund transfer example (ttype 2):',
        copyLabel: 'Copy refund transfer example',
        kind: 'json',
        content:
          '{"token":"1e5e5ad8-a2b09164-b240b1f1-e1ef5c62","gid":1001,"bet":10,"win":0,"game_type":"refund","ttype":2,"tranid":"1001-rnd8841-refund","roundid":"rnd8841"}',
      },
      {
        type: 'code',
        label: 'Exit to operator lobby (close_url):',
        copyLabel: 'Copy lobby exit snippet',
        kind: 'plain',
        content: `function exitGame(closeUrl) {
  if (!closeUrl) return window.close();
  try {
    (window.top || window).location.href = closeUrl;
  } catch {
    window.location.href = closeUrl;
  }
}`,
      },
    ],
  },
}
