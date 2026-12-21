import express from 'express'
import {
  getAdminPlayerHistory,
  getAdminPlayers,
  getAdminRevenue,
  getAdminRoundEvents,
  getAdminRounds,
  getAdminSessionById,
  getAdminSessionStats,
  listAdminSessions,
  syncAdminStats,
  trackAdminSession,
} from '../controllers/adminSessionController.js'

const adminSessionRouter = express.Router()

adminSessionRouter.post('/maintenance/sync', syncAdminStats)
adminSessionRouter.get('/track', trackAdminSession)
adminSessionRouter.get('/players', getAdminPlayers)
adminSessionRouter.get('/players/history', getAdminPlayerHistory)
adminSessionRouter.get('/rounds', getAdminRounds)
adminSessionRouter.get('/revenue', getAdminRevenue)
adminSessionRouter.get('/stats', getAdminSessionStats)
adminSessionRouter.get('/stats/by-operator', getAdminSessionStats)
adminSessionRouter.get('/stats/by-game', getAdminSessionStats)
adminSessionRouter.get('/events', getAdminRoundEvents)
adminSessionRouter.get('/events/by-operator', getAdminRoundEvents)
adminSessionRouter.get('/events/by-game', getAdminRoundEvents)
adminSessionRouter.get('/', listAdminSessions)
adminSessionRouter.get('/:sessionId', getAdminSessionById)

export default adminSessionRouter
