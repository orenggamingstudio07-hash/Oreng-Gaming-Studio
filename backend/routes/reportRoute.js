import express from 'express'
import {
  getAnalytics,
  getApiLogs,
  getDashboardStats,
  getPlayerHistory,
  getPlayers,
  getRevenue,
  getSettlementHistory,
  getSettlementReport,
  getTransactions,
  updateSettlementStatus,
  getWallet,
} from '../controllers/reportController.js'

const reportRouter = express.Router()

reportRouter.get('/dashboard/stats', getDashboardStats)
reportRouter.get('/players', getPlayers)
reportRouter.get('/players/history', getPlayerHistory)
reportRouter.get('/transactions', getTransactions)
reportRouter.get('/wallet', getWallet)
reportRouter.get('/revenue', getRevenue)
reportRouter.get('/settlements', getSettlementReport)
reportRouter.get('/settlements/history', getSettlementHistory)
reportRouter.patch('/settlements/status', updateSettlementStatus)
reportRouter.get('/analytics', getAnalytics)
reportRouter.get('/api-logs', getApiLogs)

export default reportRouter
