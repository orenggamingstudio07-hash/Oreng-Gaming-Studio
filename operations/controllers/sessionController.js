import crypto from 'crypto'
import PlayerSession from '../model/playerSession.js'
import SessionEvent from '../model/sessionEvent.js'
import {
  fetchActiveGames,
  fetchGameByGid,
  fetchOperatorByPartnerCode,
} from '../services/backendApi.js'
import {
  recordSessionCreated,
  recordSessionExpired,
  recordSessionLaunched,
} from '../services/statsSync.js'

const DEFAULT_SESSION_TTL_SECONDS = 3600
const OP_TYPE_LOGIN = '1050'
const OP_TYPE_PROVIDER_LIST = '1070'
const OP_TYPE_GAME_LIST = '1071'

const sendError = (res, statusCode, message = 'ERR-0000: Generic error.') =>
  res.status(statusCode).json({
    status: false,
    message,
  })

const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

const generateSessionToken = () => {
  const hex = crypto.randomBytes(16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 16)}-${hex.slice(16, 24)}-${hex.slice(24, 32)}`
}

const computeMd5 = (identifier, privateApiKey) =>
  crypto.createHash('md5').update(`${identifier}${privateApiKey}`).digest('hex')

const normalizeIp = (rawIp) => {
  if (!rawIp || typeof rawIp !== 'string') return null
  const first = rawIp.split(',')[0].trim()
  return first.replace(/^::ffff:/i, '')
}

const getClientIp = (req) =>
  normalizeIp(
    req.headers['x-forwarded-for'] ||
      req.ip ||
      req.socket?.remoteAddress ||
      null
  )

const ipv4ToInt = (ip) => {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let acc = 0
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null
    const num = Number(part)
    if (num < 0 || num > 255) return null
    acc = (acc << 8) | num
  }
  return acc >>> 0
}

const isIpAllowed = (clientIp, whitelist) => {
  if (!Array.isArray(whitelist) || whitelist.length === 0) return true
  if (!clientIp) return false

  for (const rawEntry of whitelist) {
    if (typeof rawEntry !== 'string') continue
    const entry = normalizeIp(rawEntry)
    if (!entry) continue

    if (entry === '*' || entry === clientIp) return true

    if (entry.includes('/')) {
      const [network, prefixStr] = entry.split('/')
      const prefix = Number(prefixStr)
      const clientInt = ipv4ToInt(clientIp)
      const networkInt = ipv4ToInt(network)
      if (
        clientInt !== null &&
        networkInt !== null &&
        Number.isInteger(prefix) &&
        prefix >= 0 &&
        prefix <= 32
      ) {
        const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0
        if ((clientInt & mask) === (networkInt & mask)) return true
      }
    }
  }

  return false
}

const parseHttpUrl = (value) => {
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url
  } catch {
    return null
  }
}

const extractAllowedDomain = (entry) => {
  const trimmed = String(entry || '').trim().toLowerCase()
  if (!trimmed) return null
  if (trimmed.includes('://')) {
    const parsed = parseHttpUrl(trimmed)
    return parsed ? parsed.hostname.toLowerCase() : null
  }
  return trimmed.replace(/\/.*$/, '').replace(/:\d+$/, '')
}

const isCallbackDomainAllowed = (callbackUrl, allowedDomains) => {
  if (!Array.isArray(allowedDomains) || allowedDomains.length === 0) {
    return true
  }

  const hostname = callbackUrl.hostname.toLowerCase()
  for (const entry of allowedDomains) {
    const normalized = extractAllowedDomain(entry)
    if (!normalized) continue
    if (normalized === '*') return true

    if (normalized.startsWith('*.')) {
      const base = normalized.slice(2)
      if (hostname === base || hostname.endsWith(`.${base}`)) return true
    } else if (hostname === normalized || hostname.endsWith(`.${normalized}`)) {
      return true
    }
  }

  return false
}

const buildLaunchUrl = (sessionToken) => {
  const base = process.env.GAME_LAUNCH_BASE_URL?.trim()
  if (!base) return null
  const separator = base.includes('?') ? '&' : '?'
  return `${base}${separator}token=${encodeURIComponent(sessionToken)}`
}

const handleLoginOperation = async ({ req, res, operator, clientIp, body }) => {
  const username =
    typeof body.username === 'string' ? body.username.trim() : ''
  const md5 =
    typeof body.md5 === 'string' ? body.md5.trim().toLowerCase() : ''
  const user_id =
    body.user_id !== undefined && body.user_id !== null && String(body.user_id).trim()
      ? String(body.user_id).trim()
      : null
  const currency =
    typeof body.currency === 'string' && body.currency.trim()
      ? body.currency.trim().toUpperCase()
      : null
  const customToken =
    typeof body.token === 'string' && body.token.trim()
      ? body.token.trim()
      : null
  const close_url =
    typeof body.close_url === 'string' && body.close_url.trim()
      ? body.close_url.trim()
      : null
  const callback_url =
    typeof body.callback_url === 'string' && body.callback_url.trim()
      ? body.callback_url.trim()
      : null
  const lang =
    typeof body.lang === 'string' && body.lang.trim()
      ? body.lang.trim().toLowerCase()
      : null

  const missingFields = []
  if (!username) missingFields.push('username')
  if (!md5) missingFields.push('md5')

  if (missingFields.length > 0) {
    return sendError(
      res,
      400,
      `ERR-0005: Missing required parameters: ${missingFields.join(', ')}.`
    )
  }

  const md5Identifier = user_id || username
  const expectedMd5 = computeMd5(md5Identifier, operator.private_api_key)
  if (!safeEqual(md5, expectedMd5)) {
    return sendError(res, 401, 'ERR-0006: Invalid MD5 signature.')
  }

  if (currency) {
    if (!/^[A-Z]{3}$/.test(currency)) {
      return sendError(
        res,
        400,
        'ERR-0007: Currency must be a 3-letter ISO code.'
      )
    }

    if (
      Array.isArray(operator.allowed_currencies) &&
      operator.allowed_currencies.length > 0 &&
      !operator.allowed_currencies.includes(currency)
    ) {
      return sendError(
        res,
        400,
        `ERR-0007: Currency ${currency} is not allowed for this operator.`
      )
    }
  }

  if (close_url && !parseHttpUrl(close_url)) {
    return sendError(res, 400, 'ERR-0008: Invalid close_url.')
  }

  if (callback_url) {
    const parsedCallbackUrl = parseHttpUrl(callback_url)
    if (!parsedCallbackUrl) {
      return sendError(res, 400, 'ERR-0008: Invalid callback_url.')
    }
    if (
      !isCallbackDomainAllowed(
        parsedCallbackUrl,
        operator.allowed_callback_domains
      )
    ) {
      return sendError(res, 403, 'ERR-0009: Callback domain is not allowed.')
    }
  }

  const ttlSeconds = Number(process.env.SESSION_TTL_SECONDS)
  const effectiveTtl =
    Number.isFinite(ttlSeconds) && ttlSeconds > 0
      ? ttlSeconds
      : DEFAULT_SESSION_TTL_SECONDS

  const sessionToken = customToken || generateSessionToken()
  const launchUrl = buildLaunchUrl(sessionToken)
  const expiresAt = new Date(Date.now() + effectiveTtl * 1000)
  const userAgent =
    typeof req.headers['user-agent'] === 'string'
      ? req.headers['user-agent']
      : null

  let session
  try {
    session = await PlayerSession.create({
      operator_id: operator._id,
      partner_code: operator.partner_code,
      user_id,
      username,
      currency,
      lang,
      opType: OP_TYPE_LOGIN,
      session_token: sessionToken,
      launch_url: launchUrl,
      close_url,
      callback_url,
      status: 'created',
      expires_at: expiresAt,
      ip_address: clientIp,
      user_agent: userAgent,
      metadata: {
        token_provided_by_operator: Boolean(customToken),
      },
    })
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, 'ERR-0010: Session token must be unique.')
    }
    throw error
  }

  await SessionEvent.create({
    session_id: session._id,
    operator_id: operator._id,
    event_type: 'session_created',
    event_data: {
      partner_code: operator.partner_code,
      user_id,
      username,
      currency,
      lang,
      opType: OP_TYPE_LOGIN,
      close_url,
      callback_url,
      ip_address: clientIp,
    },
  })

  await recordSessionCreated(session)

  return res.status(200).json({
    status: true,
    message: sessionToken,
  })
}

const resolveGameId = (game) => {
  if (
    game?.metadata?.gid !== undefined &&
    game?.metadata?.gid !== null &&
    String(game.metadata.gid).trim() !== ''
  ) {
    return game.metadata.gid
  }
  if (typeof game?.code === 'string' && /^\d+$/.test(game.code.trim())) {
    return Number(game.code.trim())
  }
  return game?.code || String(game?._id || '')
}

const resolveGameCurrencies = (game, operator) => {
  const gameCurrencies = Array.isArray(game?.supportedCurrencies)
    ? Array.from(
        new Set(
          game.supportedCurrencies
            .filter((c) => typeof c === 'string' && c.trim())
            .map((c) => c.trim().toUpperCase())
        )
      )
    : []

  const operatorCurrencies = Array.isArray(operator?.allowed_currencies)
    ? Array.from(
        new Set(
          operator.allowed_currencies
            .filter((c) => typeof c === 'string' && c.trim())
            .map((c) => c.trim().toUpperCase())
        )
      )
    : []

  if (gameCurrencies.length > 0 && operatorCurrencies.length > 0) {
    return gameCurrencies.filter((c) => operatorCurrencies.includes(c))
  }
  if (gameCurrencies.length > 0) return gameCurrencies
  return operatorCurrencies
}

const validateOptionalCurrencyFilter = (body, operator) => {
  const raw =
    typeof body.currency === 'string' && body.currency.trim()
      ? body.currency.trim().toUpperCase()
      : null

  if (!raw) return { currency: null, error: null }

  if (!/^[A-Z]{3}$/.test(raw)) {
    return {
      currency: null,
      error: {
        statusCode: 400,
        message: 'ERR-0007: Currency must be a 3-letter ISO code.',
      },
    }
  }

  if (
    Array.isArray(operator.allowed_currencies) &&
    operator.allowed_currencies.length > 0 &&
    !operator.allowed_currencies.includes(raw)
  ) {
    return {
      currency: null,
      error: {
        statusCode: 400,
        message: `ERR-0007: Currency ${raw} is not allowed for this operator.`,
      },
    }
  }

  return { currency: raw, error: null }
}

const handleGameListOperation = async ({ res, operator, body }) => {
  const { currency, error } = validateOptionalCurrencyFilter(body, operator)
  if (error) {
    return sendError(res, error.statusCode, error.message)
  }

  const defaultProvider = (
    process.env.DEFAULT_PROVIDER_CODE || 'gamotech'
  ).trim()

  const activeGames = await fetchActiveGames()
  const message = []

  for (const game of activeGames) {
    if (game.maintenanceMode) continue

    const currencies = resolveGameCurrencies(game, operator)
    if (currency && currencies.length > 0 && !currencies.includes(currency)) {
      continue
    }

    const devices =
      Array.isArray(game.metadata?.device) && game.metadata.device.length > 0
        ? game.metadata.device
        : ['desktop', 'mobile']

    const provider =
      typeof game.metadata?.provider === 'string' &&
      game.metadata.provider.trim()
        ? game.metadata.provider.trim()
        : defaultProvider

    message.push({
      id: resolveGameId(game),
      name: game.name,
      media: game.thumbnail || game.icon || game.banner || '',
      provider,
      device: devices,
      currencies,
    })
  }

  return res.status(200).json({
    status: true,
    message,
  })
}

const handleProviderListOperation = async ({ res, operator, body }) => {
  const { currency, error } = validateOptionalCurrencyFilter(body, operator)
  if (error) {
    return sendError(res, error.statusCode, error.message)
  }

  const defaultCode = (
    process.env.DEFAULT_PROVIDER_CODE || 'gamotech'
  ).trim()
  const defaultName = (
    process.env.DEFAULT_PROVIDER_NAME || 'Gamotech'
  ).trim()

  const activeGames = await fetchActiveGames()
  const providersMap = new Map()

  for (const game of activeGames) {
    if (game.maintenanceMode) continue

    const currencies = resolveGameCurrencies(game, operator)
    if (currency && currencies.length > 0 && !currencies.includes(currency)) {
      continue
    }

    const code =
      typeof game.metadata?.provider === 'string' &&
      game.metadata.provider.trim()
        ? game.metadata.provider.trim().toLowerCase()
        : defaultCode.toLowerCase()

    if (!providersMap.has(code)) {
      providersMap.set(code, {
        id: providersMap.size + 1,
        code,
        image:
          typeof game.metadata?.providerImage === 'string'
            ? game.metadata.providerImage
            : '',
        name:
          typeof game.metadata?.providerName === 'string' &&
          game.metadata.providerName.trim()
            ? game.metadata.providerName.trim()
            : code === defaultCode.toLowerCase()
              ? defaultName
              : code,
      })
    }
  }

  return res.status(200).json({
    status: true,
    message: Array.from(providersMap.values()),
  })
}

export const handlePartnerOperation = async (req, res) => {
  try {
    const partnerCode = req.params.partner_code?.trim().toUpperCase()
    if (!partnerCode) {
      return sendError(res, 400, 'ERR-0001: Invalid partner code.')
    }

    const operator = await fetchOperatorByPartnerCode(partnerCode)
    if (!operator) {
      return sendError(res, 404, 'ERR-0001: Invalid partner code.')
    }

    if (operator.status !== 'active') {
      return sendError(res, 403, 'ERR-0002: Operator account is not active.')
    }

    const clientIp = getClientIp(req)
    if (!isIpAllowed(clientIp, operator.ip_whitelist)) {
      return sendError(res, 403, 'ERR-0003: IP address is not whitelisted.')
    }

    const apiKeyHeader =
      typeof req.headers['api-key'] === 'string'
        ? req.headers['api-key'].trim()
        : ''
    if (!apiKeyHeader || !safeEqual(apiKeyHeader, operator.private_api_key)) {
      return sendError(res, 401, 'ERR-0004: Invalid API key.')
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const opType =
      body.opType !== undefined && body.opType !== null
        ? String(body.opType).trim()
        : ''

    if (!opType) {
      return sendError(
        res,
        400,
        'ERR-0005: Missing required parameters: opType.'
      )
    }

    switch (opType) {
      case OP_TYPE_LOGIN:
        return await handleLoginOperation({
          req,
          res,
          operator,
          clientIp,
          body,
        })
      case OP_TYPE_PROVIDER_LIST:
        return await handleProviderListOperation({
          res,
          operator,
          body,
        })
      case OP_TYPE_GAME_LIST:
        return await handleGameListOperation({
          res,
          operator,
          body,
        })
      default:
        return sendError(
          res,
          400,
          `ERR-0005: Unsupported opType "${opType}".`
        )
    }
  } catch (error) {
    console.error('Error handling partner operation:', error)
    return sendError(res, 500, 'ERR-0000: Generic error.')
  }
}

export const launchGame = async (req, res) => {
  try {
    const partnerCode = req.params.partner_code?.trim().toUpperCase()
    const gid = req.params.gid?.trim()
    const token = req.params.token?.trim()

    if (!partnerCode || !gid || !token) {
      return sendError(
        res,
        400,
        'ERR-0005: Missing required parameters: partner_code, gid, token.'
      )
    }

    const extsess =
      typeof req.query.extsess === 'string' && req.query.extsess.trim()
        ? req.query.extsess.trim()
        : null
    const queryLang =
      typeof req.query.lang === 'string' && req.query.lang.trim()
        ? req.query.lang.trim().toLowerCase()
        : null

    const session = await PlayerSession.findOne({
      partner_code: partnerCode,
      session_token: token,
    }).select('+session_token')

    if (!session) {
      return sendError(res, 404, 'ERR-0011: Invalid session token.')
    }

    if (session.status === 'closed' || session.status === 'failed') {
      return sendError(res, 403, 'ERR-0012: Session is no longer active.')
    }

    const isExpired =
      session.status === 'expired' ||
      (session.expires_at && Date.now() > new Date(session.expires_at).getTime())

    if (isExpired) {
      if (session.status !== 'expired') {
        const prevStatus = session.status
        session.status = 'expired'
        await session.save()
        await SessionEvent.create({
          session_id: session._id,
          operator_id: session.operator_id,
          event_type: 'session_expired',
          event_data: {
            partner_code: partnerCode,
            gid,
          },
        })
        await recordSessionExpired({ session, prevStatus })
      }
      return sendError(res, 410, 'ERR-0013: Session has expired.')
    }

    const [operator, game] = await Promise.all([
      fetchOperatorByPartnerCode(partnerCode),
      fetchGameByGid(gid),
    ])

    if (!operator || operator.status !== 'active') {
      return sendError(res, 403, 'ERR-0002: Operator account is not active.')
    }

    if (!game) {
      return sendError(res, 404, 'ERR-0014: Game not found.')
    }

    if (game.status !== 'ACTIVE' || game.maintenanceMode) {
      return sendError(res, 503, 'ERR-0015: Game is currently unavailable.')
    }

    const parsedLaunchUrl = parseHttpUrl(game.launchUrl)
    if (!parsedLaunchUrl) {
      return sendError(
        res,
        500,
        'ERR-0016: Game launch URL is not configured.'
      )
    }

    const effectiveLang = queryLang || session.lang || null
    const effectiveExtsess = extsess || session.extsess || null

    parsedLaunchUrl.searchParams.set('token', token)
    parsedLaunchUrl.searchParams.set('partner_code', session.partner_code)
    parsedLaunchUrl.searchParams.set('gid', gid)
    if (game.code) parsedLaunchUrl.searchParams.set('game_code', game.code)
    if (session.username) {
      parsedLaunchUrl.searchParams.set('username', session.username)
    }
    if (session.user_id) {
      parsedLaunchUrl.searchParams.set('user_id', session.user_id)
    }
    if (session.currency) {
      parsedLaunchUrl.searchParams.set('currency', session.currency)
    }
    if (effectiveLang) {
      parsedLaunchUrl.searchParams.set('lang', effectiveLang)
    }
    if (effectiveExtsess) {
      parsedLaunchUrl.searchParams.set('extsess', effectiveExtsess)
    }
    if (session.close_url) {
      parsedLaunchUrl.searchParams.set('close_url', session.close_url)
    }

    const finalLaunchUrl = parsedLaunchUrl.toString()
    const clientIp = getClientIp(req)
    const userAgent =
      typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent']
        : null

    const prevStatus = session.status
    const prevGameCode = session.metadata?.game_code || null
    const prevGid = session.gid || null

    session.status = 'active'
    session.gid = gid
    if (!session.started_at) session.started_at = new Date()
    if (effectiveLang) session.lang = effectiveLang
    if (effectiveExtsess) session.extsess = effectiveExtsess
    session.launch_url = finalLaunchUrl
    session.metadata = {
      ...(session.metadata || {}),
      game_id: game._id,
      game_code: game.code,
      game_name: game.name,
    }
    await session.save()

    await SessionEvent.create({
      session_id: session._id,
      operator_id: session.operator_id,
      event_type: 'game_opened',
      event_data: {
        partner_code: session.partner_code,
        gid,
        game_id: game._id,
        game_code: game.code,
        game_name: game.name,
        extsess: effectiveExtsess,
        lang: effectiveLang,
        launch_url: finalLaunchUrl,
        ip_address: clientIp,
        user_agent: userAgent,
      },
    })

    await recordSessionLaunched({
      session,
      prevStatus,
      prevGameCode,
      prevGid,
    })

    return res.redirect(302, finalLaunchUrl)
  } catch (error) {
    console.error('Error launching game:', error)
    return sendError(res, 500, 'ERR-0000: Generic error.')
  }
}

export { handlePartnerOperation as createPlayerSession }
