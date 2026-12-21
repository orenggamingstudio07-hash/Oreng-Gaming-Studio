import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5001/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export const loginAdmin = (email, password) =>
  api.post('/login', { email, password })

export const verifyMfaLogin = (data) => api.post('/mfa/login/verify', data)

export const getMfaStatus = () => api.get('/mfa/status')

export const setupMfa = () => api.post('/mfa/setup')

export const cancelMfaSetup = () => api.delete('/mfa/setup')

export const verifyMfaSetup = (code) => api.post('/mfa/verify', { code })

export const regenerateMfaRecoveryCodes = (code) =>
  api.post('/mfa/recovery-codes', { code })

export const disableMfa = (data) => api.post('/mfa/disable', data)

export const getDashboardStats = () => api.get('/dashboard/stats')

export const getPlayers = (params) => api.get('/players', { params })

export const getPlayerHistory = (params) => api.get('/players/history', { params })

export const getTransactions = () => api.get('/transactions')

export const getWallet = () => api.get('/wallet')

export const getRevenue = (params) => api.get('/revenue', { params })

export const getSettlementReport = (params) => api.get('/settlements', { params })

export const getSettlementHistory = (params) =>
  api.get('/settlements/history', { params })

export const updateSettlementStatus = (data) =>
  api.patch('/settlements/status', data)

export const getAnalytics = () => api.get('/analytics')

export const getApiLogs = () => api.get('/api-logs')

export const getGames = (params) => api.get('/games', { params })

export const getGamesAdmins = (params) => api.get('/games-admin', { params })

export const getGamesAdminById = (id) => api.get(`/games-admin/${id}`)

export const getGamesAdminByGame = (gameId) =>
  api.get(`/games-admin/by-game/${encodeURIComponent(gameId)}`)

export const getGamesAdminCredentials = (id) => api.get(`/games-admin/${id}/credentials`)

export const launchGamesAdmin = (id) => api.post(`/games-admin/${id}/launch`)

export const createGamesAdmin = (data) => api.post('/games-admin', data)

export const updateGamesAdmin = (id, data) => api.put(`/games-admin/${id}`, data)

export const deleteGamesAdmin = (id) => api.delete(`/games-admin/${id}`)

export const createGame = (data) => api.post('/games', data)

export const getGameById = (id) => api.get(`/games/${id}`)

export const updateGame = (id, data) => api.put(`/games/${id}`, data)

export const deleteGame = (id) => api.delete(`/games/${id}`)

export const presignGameMedia = (data) => api.post('/games/media/presign', data)

export const uploadGameMediaViaBackend = (file, { mediaType, gameSlug, onProgress } = {}) => {
  const formData = new FormData()
  formData.append('file', file)
  if (mediaType) formData.append('mediaType', mediaType)
  if (gameSlug) formData.append('gameSlug', gameSlug)

  return api.post('/games/media/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    },
  })
}

export const uploadGameMediaDirect = async (
  file,
  { mediaType = 'thumbnail', gameSlug = '', onProgress } = {}
) => {
  const contentType = file.type || 'application/octet-stream'
  const { data } = await presignGameMedia({
    filename: file.name,
    contentType,
    mediaType,
    gameSlug,
  })

  try {
    await axios.put(data.uploadUrl, file, {
      headers: {
        'Content-Type': data.contentType || contentType,
      },
      onUploadProgress: (event) => {
        if (onProgress && event.total) {
          onProgress(Math.round((event.loaded / event.total) * 100))
        }
      },
    })

    return {
      cdnUrl: data.cdnUrl,
      key: data.key,
    }
  } catch (s3Error) {
    // Only fall back to backend-streamed S3 upload if direct browser PUT was blocked by network/CORS
    if (s3Error.response) {
      throw s3Error
    }
    const fallback = await uploadGameMediaViaBackend(file, {
      mediaType,
      gameSlug,
      onProgress,
    })
    return {
      cdnUrl: fallback.data.cdnUrl,
      key: fallback.data.key,
    }
  }
}

export const getOperators = (params) => api.get('/operators', { params })

export const createOperator = (data) => api.post('/operators', data)

export const getOperatorById = (id) => api.get(`/operators/${id}`)

export const updateOperator = (id, data) => api.put(`/operators/${id}`, data)

export const deleteOperator = (id) => api.delete(`/operators/${id}`)

export const getAdmins = () => api.get('/')

export default api
