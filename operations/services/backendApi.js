const getBaseUrl = () =>
  (process.env.BACKEND_API_URL || 'http://localhost:5001/api/v1').replace(
    /\/+$/,
    ''
  )

const buildHeaders = () => {
  const headers = {
    Accept: 'application/json',
  }

  if (process.env.INTERNAL_SERVICE_KEY?.trim()) {
    headers['X-Internal-Key'] = process.env.INTERNAL_SERVICE_KEY.trim()
  }

  return headers
}

export const fetchOperatorByPartnerCode = async (partnerCode) => {
  const normalizedCode = partnerCode.trim().toUpperCase()

  const response = await fetch(
    `${getBaseUrl()}/operators/partner/${encodeURIComponent(normalizedCode)}`,
    {
      method: 'GET',
      headers: buildHeaders(),
      signal: AbortSignal.timeout(8000),
    }
  )

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(
      `Backend operator lookup failed (${response.status}): ${text}`
    )
  }

  const data = await response.json()
  return data?.operator || null
}

export const fetchGameByGid = async (gid) => {
  const normalizedGid = String(gid).trim()

  const response = await fetch(
    `${getBaseUrl()}/games/lookup/${encodeURIComponent(normalizedGid)}`,
    {
      method: 'GET',
      headers: buildHeaders(),
      signal: AbortSignal.timeout(8000),
    }
  )

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Backend game lookup failed (${response.status}): ${text}`)
  }

  const data = await response.json()
  return data?.game || null
}

export const fetchActiveGames = async () => {
  const response = await fetch(`${getBaseUrl()}/games?status=ACTIVE`, {
    method: 'GET',
    headers: buildHeaders(),
    signal: AbortSignal.timeout(8000),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Backend games list failed (${response.status}): ${text}`)
  }

  const data = await response.json()
  return Array.isArray(data?.games) ? data.games : []
}
