import crypto from 'crypto'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

function getEncryptionKey() {
  const rawKey = (process.env.MFA_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY || '').trim()
  if (!rawKey) {
    throw new Error('MFA_ENCRYPTION_KEY environment variable is required for MFA secret encryption')
  }

  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, 'hex')
  }

  return crypto.createHash('sha256').update(rawKey, 'utf8').digest()
}

/**
 * Encrypts a plaintext string using AES-256-GCM and returns "iv:authTag:ciphertext" (hex).
 */
export function encryptText(plainText) {
  if (typeof plainText !== 'string' || !plainText) {
    throw new Error('Cannot encrypt empty or non-string value')
  }

  const key = getEncryptionKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`
}

/**
 * Decrypts a string encoded as "iv:authTag:ciphertext" (hex) using AES-256-GCM.
 */
export function decryptText(payload) {
  if (typeof payload !== 'string' || !payload) {
    throw new Error('Invalid encrypted payload')
  }

  const parts = payload.split(':')
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted payload')
  }

  const [ivHex, authTagHex, encryptedHex] = parts
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const encrypted = Buffer.from(encryptedHex, 'hex')

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid encryption metadata lengths')
  }

  const key = getEncryptionKey()
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)

  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}

export function normalizeRecoveryCode(code) {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

export function hashRecoveryCode(code) {
  const normalized = normalizeRecoveryCode(code)
  if (!normalized) {
    throw new Error('Recovery code cannot be empty')
  }

  return crypto.createHmac('sha256', getEncryptionKey()).update(normalized, 'utf8').digest('hex')
}

export function generateRecoveryCodes(count = 8) {
  const plainCodes = []
  const hashedCodes = []

  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase()
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`
    plainCodes.push(formatted)
    hashedCodes.push(hashRecoveryCode(formatted))
  }

  return { plainCodes, hashedCodes }
}

/**
 * Checks a plaintext recovery code against stored HMAC hashes and returns
 * { matched: boolean, remainingHashes: string[] } with the matched hash removed.
 */
export function consumeRecoveryCode(inputCode, storedHashes = []) {
  const normalized = normalizeRecoveryCode(inputCode)
  if (!normalized || !Array.isArray(storedHashes) || storedHashes.length === 0) {
    return { matched: false, remainingHashes: storedHashes || [] }
  }

  const candidateBuf = Buffer.from(hashRecoveryCode(normalized), 'hex')
  let matchIndex = -1

  for (let i = 0; i < storedHashes.length; i += 1) {
    const storedBuf = Buffer.from(String(storedHashes[i]), 'hex')
    if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(candidateBuf, storedBuf)) {
      matchIndex = i
      break
    }
  }

  if (matchIndex === -1) {
    return { matched: false, remainingHashes: storedHashes }
  }

  const remainingHashes = storedHashes.filter((_, index) => index !== matchIndex)
  return { matched: true, remainingHashes }
}
