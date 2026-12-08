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

export const OP_TYPE_BALANCE = 2051
export const OP_TYPE_CREDIT_TRANSFER = 2052

export const ALLOWED_GAME_TYPES = new Set([
  'bet',
  'win',
  'spin',
  'freespin',
  'bonus',
  'gamble',
  'gamble_collect',
  'tip',
  'commission',
  'refund',
])

export const ALLOWED_TTYPES = new Set([1, 2])

export const postOperatorCallback = async ({
  callbackUrl,
  privateApiKey,
  allowedCallbackDomains,
  payload,
}) => {
  const parsedUrl = parseHttpUrl(callbackUrl)
  if (!parsedUrl) {
    return {
      ok: false,
      statusCode: 400,
      message: 'ERR-0008: Invalid callback_url.',
    }
  }

  if (!isCallbackDomainAllowed(parsedUrl, allowedCallbackDomains)) {
    return {
      ok: false,
      statusCode: 403,
      message: 'ERR-0009: Callback domain is not allowed.',
    }
  }

  const timeoutMs = Number(process.env.CALLBACK_TIMEOUT_MS)
  const effectiveTimeout =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10000

  let response
  try {
    response = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Api-Key': privateApiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(effectiveTimeout),
    })
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      message: `ERR-0020: Callback request failed (${error.message}).`,
    }
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    return {
      ok: false,
      statusCode: 502,
      message: 'ERR-0021: Invalid JSON response from operator callback.',
    }
  }

  if (!response.ok || data?.status !== true) {
    return {
      ok: false,
      statusCode: response.ok ? 400 : response.status,
      message:
        typeof data?.message === 'string' && data.message.trim()
          ? data.message.trim()
          : 'ERR-0000: Generic error.',
      raw: data,
    }
  }

  return {
    ok: true,
    statusCode: 200,
    data,
  }
}

export const requestOperatorBalance = async ({ session, operator }) => {
  const payload = {
    opType: OP_TYPE_BALANCE,
    token: session.session_token,
    user_id: session.user_id || session.username,
  }

  if (session.extsess) {
    payload.extsess = session.extsess
  }

  const result = await postOperatorCallback({
    callbackUrl: session.callback_url,
    privateApiKey: operator.private_api_key,
    allowedCallbackDomains: operator.allowed_callback_domains,
    payload,
  })

  if (!result.ok) {
    return {
      ok: false,
      statusCode: result.statusCode,
      message: result.message,
      payload,
    }
  }

  const balance = Number(result.data?.message)
  if (!Number.isFinite(balance)) {
    return {
      ok: false,
      statusCode: 502,
      message: 'ERR-0022: Operator returned an invalid balance value.',
      payload,
    }
  }

  return {
    ok: true,
    statusCode: 200,
    balance,
    payload,
  }
}

export const requestOperatorCreditTransfer = async ({
  session,
  operator,
  bet,
  win,
  gid,
  game_type,
  tranid,
  ttype,
  roundid = null,
}) => {
  const resolvedGid =
    typeof gid === 'string' && /^\d+$/.test(gid.trim())
      ? Number(gid.trim())
      : gid

  const payload = {
    opType: OP_TYPE_CREDIT_TRANSFER,
    token: session.session_token,
    user_id: session.user_id || session.username,
    bet,
    win,
    gid: resolvedGid,
    game_type,
    tranid: String(tranid),
    ttype,
  }

  if (roundid) {
    payload.roundid = String(roundid)
  }

  if (session.extsess) {
    payload.extsess = session.extsess
  }

  const result = await postOperatorCallback({
    callbackUrl: session.callback_url,
    privateApiKey: operator.private_api_key,
    allowedCallbackDomains: operator.allowed_callback_domains,
    payload,
  })

  if (!result.ok) {
    return {
      ok: false,
      statusCode: result.statusCode,
      message: result.message,
      payload,
    }
  }

  const balance = Number(result.data?.message)
  if (!Number.isFinite(balance)) {
    return {
      ok: false,
      statusCode: 502,
      message: 'ERR-0022: Operator returned an invalid balance value.',
      payload,
    }
  }

  return {
    ok: true,
    statusCode: 200,
    balance,
    payload,
  }
}
