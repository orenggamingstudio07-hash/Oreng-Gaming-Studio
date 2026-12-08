import jwt from 'jsonwebtoken'
import Admin from '../model/admin.js'

export async function requireAdminAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || ''
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      })
    }

    const token = authHeader.slice(7).trim()
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      })
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    if (!decoded || !decoded.id || decoded.purpose === 'mfa_pending') {
      return res.status(401).json({
        success: false,
        message: 'Complete MFA verification before accessing this resource',
      })
    }

    const admin = await Admin.findById(decoded.id).select('-password')
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Admin account not found',
      })
    }

    req.admin = admin
    next()
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired session token',
    })
  }
}
