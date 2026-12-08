import express from 'express'
import {
  cancelMfaSetup,
  disableMfa,
  getMfaStatus,
  regenerateRecoveryCodes,
  setupMfa,
  verifyMfaLogin,
  verifyMfaSetup,
} from '../controllers/mfaController.js'
import { requireAdminAuth } from '../middleware/authMiddleware.js'

const mfaRouter = express.Router()

// Step 6: Second-factor verification during admin login (authenticated via mfaToken)
mfaRouter.post('/login/verify', verifyMfaLogin)

// Authenticated admin MFA management endpoints
mfaRouter.get('/status', requireAdminAuth, getMfaStatus)
mfaRouter.post('/setup', requireAdminAuth, setupMfa)
mfaRouter.delete('/setup', requireAdminAuth, cancelMfaSetup)
// Step 7: Confirm authenticator setup and enable MFA
mfaRouter.post('/verify', requireAdminAuth, verifyMfaSetup)
mfaRouter.post('/recovery-codes', requireAdminAuth, regenerateRecoveryCodes)
mfaRouter.post('/disable', requireAdminAuth, disableMfa)

export default mfaRouter
