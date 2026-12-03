import {
  getEventsByGame as fetchEventsByGame,
  getEventsByOperator as fetchEventsByOperator,
  getRounds as fetchRounds,
  getSessionById as fetchSessionById,
  getSessionStats as fetchSessionStats,
  getStatsByGame as fetchStatsByGame,
  getStatsByOperator as fetchStatsByOperator,
  listSessions as fetchSessions,
  trackSessionByToken,
} from '../services/sessionApi.js'

const forwardError = (res, error) => {
  const status = error.response?.status || 500
  const payload = error.response?.data || {
    success: false,
    message: error.message || 'Operations session request failed',
  }
  res.status(status).json(payload)
}

const pickQuery = (query, keys) => {
  const params = {}
  for (const key of keys) {
    if (query[key] !== undefined && query[key] !== '') {
      params[key] = query[key]
    }
  }
  return params
}

export const listSessions = async (req, res) => {
  try {
    const params = pickQuery(req.query, [
      'page',
      'limit',
      'operatorId',
      'status',
      'gameCode',
      'from',
      'to',
    ])
    const { data } = await fetchSessions(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const trackSession = async (req, res) => {
  try {
    const { sessionToken } = req.query
    if (!sessionToken) {
      return res.status(400).json({
        success: false,
        message: 'sessionToken query parameter is required',
      })
    }

    const { data } = await trackSessionByToken(sessionToken)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getSessionStats = async (req, res) => {
  try {
    const params = pickQuery(req.query, ['operatorId', 'gameCode', 'from', 'to'])
    const { data } = await fetchSessionStats(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getStatsByOperator = async (req, res) => {
  try {
    const params = pickQuery(req.query, ['operatorId', 'gameCode', 'from', 'to'])
    if (!params.operatorId) {
      return res.status(400).json({
        success: false,
        message: 'operatorId query parameter is required',
      })
    }

    const { data } = await fetchStatsByOperator(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getStatsByGame = async (req, res) => {
  try {
    const params = pickQuery(req.query, ['gameCode', 'operatorId', 'from', 'to'])
    if (!params.gameCode) {
      return res.status(400).json({
        success: false,
        message: 'gameCode query parameter is required',
      })
    }

    const { data } = await fetchStatsByGame(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getEventsByOperator = async (req, res) => {
  try {
    const params = pickQuery(req.query, [
      'operatorId',
      'gameCode',
      'from',
      'to',
      'result',
      'page',
      'limit',
    ])
    if (!params.operatorId) {
      return res.status(400).json({
        success: false,
        message: 'operatorId query parameter is required',
      })
    }

    const { data } = await fetchEventsByOperator(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getEventsByGame = async (req, res) => {
  try {
    const params = pickQuery(req.query, [
      'gameCode',
      'operatorId',
      'from',
      'to',
      'result',
      'page',
      'limit',
    ])
    if (!params.gameCode) {
      return res.status(400).json({
        success: false,
        message: 'gameCode query parameter is required',
      })
    }

    const { data } = await fetchEventsByGame(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getSessionById = async (req, res) => {
  try {
    const { sessionId } = req.params
    const { data } = await fetchSessionById(sessionId)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}

export const getRounds = async (req, res) => {
  try {
    const params = pickQuery(req.query, [
      'q',
      'operatorId',
      'gameCode',
      'gameType',
      'result',
      'from',
      'to',
      'page',
      'limit',
    ])
    const { data } = await fetchRounds(params)
    res.status(200).json(data)
  } catch (error) {
    forwardError(res, error)
  }
}
