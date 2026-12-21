import axios from 'axios'

const getOperationsBaseUrl = () =>
  (
    process.env.OPERATIONS_API_URL ||
    process.env.SESSION_API_URL ||
    'http://localhost:3000'
  ).replace(/\/+$/, '')

const sessionApi = axios.create({
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
})

sessionApi.interceptors.request.use((config) => {
  config.baseURL = getOperationsBaseUrl()
  const internalKey = process.env.INTERNAL_SERVICE_KEY?.trim()
  const adminKey = process.env.ADMIN_API_KEY?.trim()
  if (internalKey) {
    config.headers['X-Internal-Key'] = internalKey
  }
  if (adminKey) {
    config.headers['X-Admin-Key'] = adminKey
  }
  return config
})

export const listSessions = (params) =>
  sessionApi.get('/api/v1/admin/sessions', { params })

export const trackSessionByToken = (sessionToken) =>
  sessionApi.get('/api/v1/admin/sessions/track', {
    params: { sessionToken },
  })

export const getSessionById = (sessionId) =>
  sessionApi.get(`/api/v1/admin/sessions/${sessionId}`)

export const getSessionStats = (params) =>
  sessionApi.get('/api/v1/admin/sessions/stats', { params })

export const getPlayersFromOperations = (params) =>
  sessionApi.get('/api/v1/admin/sessions/players', { params })

export const getPlayerHistoryFromOperations = (params) =>
  sessionApi.get('/api/v1/admin/sessions/players/history', { params })

export const getRounds = (params) =>
  sessionApi.get('/api/v1/admin/sessions/rounds', { params })

export const getRevenueFromOperations = (params) =>
  sessionApi.get('/api/v1/admin/sessions/revenue', { params })

export const getStatsByOperator = (params) =>
  sessionApi.get('/api/v1/admin/sessions/stats/by-operator', { params })

export const getStatsByGame = (params) =>
  sessionApi.get('/api/v1/admin/sessions/stats/by-game', { params })

export const getEventsByOperator = (params) =>
  sessionApi.get('/api/v1/admin/sessions/events/by-operator', { params })

export const getEventsByGame = (params) =>
  sessionApi.get('/api/v1/admin/sessions/events/by-game', { params })

export default sessionApi
