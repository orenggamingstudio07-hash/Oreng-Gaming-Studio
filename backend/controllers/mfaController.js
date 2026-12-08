import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import QRCode from 'qrcode'
import speakeasy from 'speakeasy'
import Admin from '../model/admin.js'
import { formatAdmin, signAdminSessionToken } from './adminController.js'
import {
  consumeRecoveryCode,
  decryptText,
  encryptText,
  generateRecoveryCodes,
} from '../utils/encryption.js'

const TOTP_ISSUER = 'Oreng Gaming Studio'

function normalizeTotpCode(code) {
  return String(code || '').replace(/\s+/g, '').trim()
}

function verifyTotpAgainstEncryptedSecret(encryptedSecret, rawCode) {
  const token = normalizeTotpCode(rawCode)
  if (!/^\d{6}$/.test(token)) {
    return false
  }

  const base32Secret = decryptText(encryptedSecret)
  return speakeasy.totp.verify({
    secret: base32Secret,
    encoding: 'base32',
    token,
    window: 1,
  })
}

export const getMfaStatus = async (req, res) => {
  try {
    const admin = req.admin
    res.status(200).json({
      success: true,
      mfaEnabled: Boolean(admin.mfaEnabled),
      hasPendingSetup: Boolean(admin.mfaPendingSecretEncrypted),
      recoveryCodesRemaining: Array.isArray(admin.mfaRecoveryCodes)
        ? admin.mfaRecoveryCodes.length
        : 0,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch MFA status',
    })
  }
}

export const setupMfa = async (req, res) => {
  try {
    const admin = await Admin.findById(req.admin._id)
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    if (admin.mfaEnabled) {
      return res.status(400).json({
        success: false,
        message: 'MFA is already enabled on this account. Disable it before reconfiguring.',
      })
    }

    const secret = speakeasy.generateSecret({
      name: `${TOTP_ISSUER} (${admin.email})`,
      issuer: TOTP_ISSUER,
      length: 20,
    })

    admin.mfaPendingSecretEncrypted = encryptText(secret.base32)
    await admin.save()

    const qrCode = await QRCode.toDataURL(secret.otpauth_url)

    return res.status(200).json({
      success: true,
      message: 'Scan the QR code with your authenticator app and enter a 6-digit code to verify',
      qrCode,
      manualEntryKey: secret.base32,
      otpauthUrl: secret.otpauth_url,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to initiate MFA setup',
    })
  }
}

export const cancelMfaSetup = async (req, res) => {
  try {
    const admin = await Admin.findById(req.admin._id)
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    admin.mfaPendingSecretEncrypted = null
    await admin.save()

    return res.status(200).json({
      success: true,
      message: 'Pending MFA setup cancelled',
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to cancel MFA setup',
    })
  }
}

export const verifyMfaSetup = async (req, res) => {
  try {
    const { code } = req.body
    const admin = await Admin.findById(req.admin._id)
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    if (admin.mfaEnabled) {
      return res.status(400).json({
        success: false,
        message: 'MFA is already enabled on this account',
      })
    }

    if (!admin.mfaPendingSecretEncrypted) {
      return res.status(400).json({
        success: false,
        message: 'No pending MFA setup found. Start MFA setup first.',
      })
    }

    const isValid = verifyTotpAgainstEncryptedSecret(admin.mfaPendingSecretEncrypted, code)
    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification code. Please enter a valid 6-digit authenticator code.',
      })
    }

    const { plainCodes, hashedCodes } = generateRecoveryCodes(8)

    admin.mfaSecretEncrypted = admin.mfaPendingSecretEncrypted
    admin.mfaPendingSecretEncrypted = null
    admin.mfaEnabled = true
    admin.mfaRecoveryCodes = hashedCodes
    await admin.save()

    return res.status(200).json({
      success: true,
      message: 'MFA enabled successfully',
      mfaEnabled: true,
      recoveryCodes: plainCodes,
      recoveryCodesRemaining: hashedCodes.length,
      admin: formatAdmin(admin),
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to verify MFA setup',
    })
  }
}

export const verifyMfaLogin = async (req, res) => {
  try {
    const { mfaToken, code, recoveryCode } = req.body
    if (!mfaToken) {
      return res.status(400).json({
        success: false,
        message: 'MFA challenge token is required',
      })
    }

    let decoded
    try {
      decoded = jwt.verify(mfaToken, process.env.JWT_SECRET)
    } catch {
      return res.status(401).json({
        success: false,
        message: 'MFA verification session expired. Please sign in again.',
      })
    }

    if (!decoded || decoded.purpose !== 'mfa_pending' || !decoded.id) {
      return res.status(401).json({
        success: false,
        message: 'Invalid MFA verification token',
      })
    }

    const admin = await Admin.findById(decoded.id)
    if (!admin || !admin.mfaEnabled || !admin.mfaSecretEncrypted) {
      return res.status(401).json({
        success: false,
        message: 'MFA is not active for this account',
      })
    }

    let recoveryCodeUsed = false

    if (recoveryCode && String(recoveryCode).trim()) {
      const { matched, remainingHashes } = consumeRecoveryCode(
        recoveryCode,
        admin.mfaRecoveryCodes
      )
      if (!matched) {
        return res.status(401).json({
          success: false,
          message: 'Invalid or already used recovery code',
        })
      }
      admin.mfaRecoveryCodes = remainingHashes
      await admin.save()
      recoveryCodeUsed = true
    } else if (code && String(code).trim()) {
      const isValid = verifyTotpAgainstEncryptedSecret(admin.mfaSecretEncrypted, code)
      if (!isValid) {
        return res.status(401).json({
          success: false,
          message: 'Invalid 6-digit verification code',
        })
      }
    } else {
      return res.status(400).json({
        success: false,
        message: 'Please provide an authenticator code or recovery code',
      })
    }

    const token = signAdminSessionToken(admin)

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      admin: formatAdmin(admin),
      recoveryCodeUsed,
      recoveryCodesRemaining: Array.isArray(admin.mfaRecoveryCodes)
        ? admin.mfaRecoveryCodes.length
        : 0,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'MFA login verification failed',
    })
  }
}

export const regenerateRecoveryCodes = async (req, res) => {
  try {
    const { code } = req.body
    const admin = await Admin.findById(req.admin._id)
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    if (!admin.mfaEnabled || !admin.mfaSecretEncrypted) {
      return res.status(400).json({
        success: false,
        message: 'MFA must be enabled to regenerate recovery codes',
      })
    }

    const isValid = verifyTotpAgainstEncryptedSecret(admin.mfaSecretEncrypted, code)
    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid 6-digit verification code',
      })
    }

    const { plainCodes, hashedCodes } = generateRecoveryCodes(8)
    admin.mfaRecoveryCodes = hashedCodes
    await admin.save()

    return res.status(200).json({
      success: true,
      message: 'Recovery codes regenerated successfully',
      recoveryCodes: plainCodes,
      recoveryCodesRemaining: hashedCodes.length,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to regenerate recovery codes',
    })
  }
}

export const disableMfa = async (req, res) => {
  try {
    const { password, code, recoveryCode } = req.body
    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Current password is required to disable MFA',
      })
    }

    const admin = await Admin.findById(req.admin._id).select('+password')
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    if (!admin.mfaEnabled || !admin.mfaSecretEncrypted) {
      return res.status(400).json({
        success: false,
        message: 'MFA is not enabled on this account',
      })
    }

    const passwordMatches = await bcrypt.compare(password, admin.password)
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect password',
      })
    }

    let factorVerified = false
    if (recoveryCode && String(recoveryCode).trim()) {
      const { matched } = consumeRecoveryCode(recoveryCode, admin.mfaRecoveryCodes)
      factorVerified = matched
    } else if (code && String(code).trim()) {
      factorVerified = verifyTotpAgainstEncryptedSecret(admin.mfaSecretEncrypted, code)
    } else {
      return res.status(400).json({
        success: false,
        message: 'Please provide an authenticator code or recovery code to disable MFA',
      })
    }

    if (!factorVerified) {
      return res.status(401).json({
        success: false,
        message: 'Invalid verification or recovery code',
      })
    }

    admin.mfaEnabled = false
    admin.mfaSecretEncrypted = null
    admin.mfaPendingSecretEncrypted = null
    admin.mfaRecoveryCodes = []
    await admin.save()

    return res.status(200).json({
      success: true,
      message: 'MFA disabled successfully',
      mfaEnabled: false,
      admin: formatAdmin(admin),
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to disable MFA',
    })
  }
}
