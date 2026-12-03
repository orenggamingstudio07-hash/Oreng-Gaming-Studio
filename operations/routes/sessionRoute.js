import express from 'express'
import {
  handlePartnerOperation,
  launchGame,
} from '../controllers/sessionController.js'

const sessionRouter = express.Router()

sessionRouter.get('/:partner_code/launch/:gid/:token', launchGame)
sessionRouter.post('/:partner_code', handlePartnerOperation)

export default sessionRouter
