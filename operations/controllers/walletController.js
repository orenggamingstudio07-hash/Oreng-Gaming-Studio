import crypto from 'crypto'
import PlayerSession from '../model/playerSession.js'
import SessionEvent from '../model/sessionEvent.js'
import { fetchOperatorByPartnerCode } from '../services/backendApi.js'
import {
  ALLOWED_GAME_TYPES,
  ALLOWED_TTYPES,
  OP_TYPE_BALANCE,
  OP_TYPE_CREDIT_TRANSFER,
  requestOperatorBalance,
  requestOperatorCreditTransfer,
} from '../services/seamlessWallet.js'
import {
  recordBalanceCallback,
  recordCreditTransfer,
  recordSessionExpired,
} from '../services/statsSync.js'

const sendError = (res, statusCode, message = 'ERR-0000: Generic error.') =>
  res.status(statusCode).json({
    status: false,
    message,
  })

const verifyInternalKey = (req) => {
  const expectedKey = process.env.INTERNAL_SERVICE_KEY?.trim()
  if (!expectedKey) return true

  const providedKey = String(req.headers['x-internal-key'] || '')
  const a = Buffer.from(providedKey)
  const b = Buffer.from(expectedKey)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export const getUserBalance = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return sendError(res, 401, 'ERR-0004: Unauthorized internal request.')
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const partnerCode =
      typeof body.partner_code === 'string' && body.partner_code.trim()
        ? body.partner_code.trim().toUpperCase()
        : null

    if (!token) {
      return sendError(
        res,
        400,
        'ERR-0005: Missing required parameters: token.'
      )
    }

    const filter = { session_token: token }
    if (partnerCode) filter.partner_code = partnerCode

    const session = await PlayerSession.findOne(filter).select('+session_token')
    if (!session) {
      return sendError(res, 404, 'ERR-0011: Invalid session token.')
    }

    if (session.status === 'closed' || session.status === 'failed') {
      return sendError(res, 403, 'ERR-0012: Session is no longer active.')
    }

    const isExpired =
      session.status === 'expired' ||
      (session.expires_at && Date.now() > new Date(session.expires_at).getTime())

    if (isExpired) {
      if (session.status !== 'expired') {
        const prevStatus = session.status
        session.status = 'expired'
        await session.save()
        await SessionEvent.create({
          session_id: session._id,
          operator_id: session.operator_id,
          event_type: 'session_expired',
          event_data: {
            partner_code: session.partner_code,
            source: 'balance',
          },
        })
        await recordSessionExpired({ session, prevStatus })
      }
      return sendError(res, 410, 'ERR-0013: Session has expired.')
    }

    if (!session.callback_url) {
      return sendError(
        res,
        400,
        'ERR-0008: Session has no callback_url configured.'
      )
    }

    const operator = await fetchOperatorByPartnerCode(session.partner_code)
    if (!operator || operator.status !== 'active') {
      return sendError(res, 403, 'ERR-0002: Operator account is not active.')
    }

    const result = await requestOperatorBalance({ session, operator })

    const eventCreatedAt = new Date()
    await SessionEvent.create({
      session_id: session._id,
      operator_id: session.operator_id,
      event_type: 'callback_received',
      event_data: {
        opType: OP_TYPE_BALANCE,
        partner_code: session.partner_code,
        user_id: session.user_id || null,
        username: session.username || null,
        callback_url: session.callback_url,
        status: result.ok,
        ...(result.ok
          ? { balance: result.balance }
          : { error: result.message }),
      },
      created_at: eventCreatedAt,
    })

    if (!result.ok) {
      return sendError(res, result.statusCode, result.message)
    }

    await recordBalanceCallback({
      session,
      balance: result.balance,
      createdAt: eventCreatedAt,
    })

    return res.status(200).json({
      status: true,
      message: result.balance,
    })
  } catch (error) {
    console.error('Error fetching user balance:', error)
    return sendError(res, 500, 'ERR-0000: Generic error.')
  }
}

const resolvePriorRoundDebitedBet = async ({ session, roundid, tranid }) => {
  if (!roundid) return 0

  const playerFilter = session.user_id
    ? {
        $or: [
          { session_id: session._id },
          { 'event_data.user_id': session.user_id },
        ],
      }
    : { session_id: session._id }

  const priorEvents = await SessionEvent.find({
    event_type: 'callback_received',
    'event_data.opType': OP_TYPE_CREDIT_TRANSFER,
    'event_data.status': true,
    'event_data.partner_code': session.partner_code,
    'event_data.roundid': roundid,
    'event_data.tranid': { $ne: tranid },
    ...playerFilter,
  })
    .select('event_data.bet event_data.ttype event_data.game_type')
    .lean()

  let netDebited = 0
  for (const ev of priorEvents) {
    const data = ev.event_data || {}
    const evBet = Number(data.bet || 0)
    const evTtype = Number(data.ttype || 1)
    const evGameType = String(data.game_type || '').toLowerCase()
    const evIsRefund = evTtype === 2 || evGameType === 'refund'
    netDebited += evIsRefund ? -evBet : evBet
  }

  return Math.max(0, netDebited)
}

export const creditTransfer = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return sendError(res, 401, 'ERR-0004: Unauthorized internal request.')
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {}
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const partnerCode =
      typeof body.partner_code === 'string' && body.partner_code.trim()
        ? body.partner_code.trim().toUpperCase()
        : null
    const userId =
      body.user_id !== undefined && body.user_id !== null && String(body.user_id).trim()
        ? String(body.user_id).trim()
        : null

    if (!token && !(partnerCode && userId)) {
      return sendError(
        res,
        400,
        'ERR-0005: Missing required parameters: token (or partner_code and user_id).'
      )
    }

    const bet = Number(body.bet)
    const win = Number(body.win)
    if (!Number.isFinite(bet) || bet < 0 || !Number.isFinite(win) || win < 0) {
      return sendError(
        res,
        400,
        'ERR-0005: bet and win must be non-negative numbers.'
      )
    }

    const game_type =
      typeof body.game_type === 'string' ? body.game_type.trim().toLowerCase() : ''
    if (!ALLOWED_GAME_TYPES.has(game_type)) {
      return sendError(
        res,
        400,
        `ERR-0005: game_type must be one of ${Array.from(ALLOWED_GAME_TYPES).join(', ')}.`
      )
    }

    const tranid =
      body.tranid !== undefined && body.tranid !== null && String(body.tranid).trim()
        ? String(body.tranid).trim()
        : ''
    if (!tranid) {
      return sendError(
        res,
        400,
        'ERR-0005: Missing required parameters: tranid.'
      )
    }

    const ttype =
      body.ttype !== undefined && body.ttype !== null && body.ttype !== ''
        ? Number(body.ttype)
        : game_type === 'refund'
          ? 2
          : 1
    if (!ALLOWED_TTYPES.has(ttype)) {
      return sendError(
        res,
        400,
        'ERR-0005: ttype must be 1 (normal play) or 2 (refund).'
      )
    }

    const rawRoundid = body.roundid ?? body.roundId ?? body.roundID
    const roundid =
      rawRoundid !== undefined && rawRoundid !== null && String(rawRoundid).trim()
        ? String(rawRoundid).trim()
        : null

    let session = null
    if (token) {
      const filter = { session_token: token }
      if (partnerCode) filter.partner_code = partnerCode
      session = await PlayerSession.findOne(filter).select('+session_token')
    } else {
      session = await PlayerSession.findOne({
        partner_code: partnerCode,
        user_id: userId,
      })
        .sort({ createdAt: -1 })
        .select('+session_token')
    }

    if (!session) {
      return sendError(res, 404, 'ERR-0011: Invalid session token.')
    }

    if (session.status === 'failed') {
      return sendError(res, 403, 'ERR-0012: Session is no longer active.')
    }

    // Prize payouts (win > 0) and refunds (ttype === 2 / game_type === 'refund')
    // are allowed even after session closure/expiry (e.g. Lottery, Virtual Sports).
    const isPrizeOrRefund = win > 0 || ttype === 2 || game_type === 'refund'
    const isSessionClosedOrExpired =
      session.status === 'closed' ||
      session.status === 'expired' ||
      (session.expires_at && Date.now() > new Date(session.expires_at).getTime())

    if (isSessionClosedOrExpired && !isPrizeOrRefund) {
      return sendError(
        res,
        session.status === 'closed' ? 403 : 410,
        session.status === 'closed'
          ? 'ERR-0012: Session is no longer active.'
          : 'ERR-0013: Session has expired.'
      )
    }

    const rawGid =
      body.gid !== undefined && body.gid !== null && String(body.gid).trim()
        ? String(body.gid).trim()
        : session.gid
    if (!rawGid) {
      return sendError(res, 400, 'ERR-0005: Missing required parameters: gid.')
    }

    if (!session.callback_url) {
      return sendError(
        res,
        400,
        'ERR-0008: Session has no callback_url configured.'
      )
    }

    const operator = await fetchOperatorByPartnerCode(session.partner_code)
    if (!operator || operator.status !== 'active') {
      return sendError(res, 403, 'ERR-0002: Operator account is not active.')
    }

    // Two-step rounds (e.g. multiplayer room fee at start, winner credit at end under the same roundid)
    // may re-send the original stake in `bet` alongside `win > 0`. Deduct only any un-debited delta so
    // the operator wallet is never charged `bet` twice and win-only settlement does not emit both bet+win.
    const isRefund = ttype === 2 || game_type === 'refund'
    let effectiveBet = bet
    let priorRoundDebitedBet = 0
    let betDeduplicatedFromRound = false

    if (!isRefund && roundid && bet > 0 && win > 0) {
      priorRoundDebitedBet = await resolvePriorRoundDebitedBet({
        session,
        roundid,
        tranid,
      })
      if (priorRoundDebitedBet > 0) {
        effectiveBet = Math.max(0, Math.round((bet - priorRoundDebitedBet) * 1e6) / 1e6)
        betDeduplicatedFromRound = effectiveBet !== bet
      }
    }

    const result = await requestOperatorCreditTransfer({
      session,
      operator,
      bet: effectiveBet,
      win,
      gid: rawGid,
      game_type,
      tranid,
      ttype,
      roundid,
    })

    const eventCreatedAt = new Date()
    await SessionEvent.create({
      session_id: session._id,
      operator_id: session.operator_id,
      event_type: 'callback_received',
      event_data: {
        opType: OP_TYPE_CREDIT_TRANSFER,
        partner_code: session.partner_code,
        user_id: session.user_id || null,
        username: session.username || null,
        currency: session.currency || null,
        game_code: session.metadata?.game_code || null,
        game_name: session.metadata?.game_name || null,
        callback_url: session.callback_url,
        gid: rawGid,
        bet: effectiveBet,
        ...(betDeduplicatedFromRound
          ? {
              reported_bet: bet,
              prior_round_debited_bet: priorRoundDebitedBet,
            }
          : {}),
        win,
        game_type,
        tranid,
        ttype,
        roundid,
        status: result.ok,
        ...(result.ok
          ? { balance: result.balance }
          : { error: result.message }),
      },
      created_at: eventCreatedAt,
    })

    if (!result.ok) {
      return sendError(res, result.statusCode, result.message)
    }

    await recordCreditTransfer({
      session,
      gid: rawGid,
      bet: effectiveBet,
      win,
      game_type,
      ttype,
      balance: result.balance,
      createdAt: eventCreatedAt,
    })

    return res.status(200).json({
      status: true,
      message: result.balance,
    })
  } catch (error) {
    console.error('Error processing credit transfer:', error)
    return sendError(res, 500, 'ERR-0000: Generic error.')
  }
}
