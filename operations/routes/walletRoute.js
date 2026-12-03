import express from 'express'
import {
  creditTransfer,
  getUserBalance,
} from '../controllers/walletController.js'

const walletRouter = express.Router()

walletRouter.post('/balance', getUserBalance)
walletRouter.post('/credit-transfer', creditTransfer)

export default walletRouter
