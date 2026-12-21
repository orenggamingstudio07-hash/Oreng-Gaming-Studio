import crypto from 'crypto'
import mongoose from 'mongoose'
import DailyPlayerStats from '../model/dailyPlayerStats.js'
import DailyStats from '../model/dailyStats.js'
import PlayerSession from '../model/playerSession.js'
import PlayerStats from '../model/playerStats.js'
import SessionEvent from '../model/sessionEvent.js'
import { ensureStatsReady, runStatsMaintenance } from '../services/statsSync.js'
import {
  UNASSIGNED_GAME_CODE,
  buildDayRangeFilter,
  classifyRoundResult,
  formatChartDateLabel,
  getReportingDayKey,
  shiftDayKey,
} from '../utils/statsDate.js'

const safeEqual = (a, b) => {
  if (!a || !b) return false
  const bufA = Buffer.from(String(a))
  const bufB = Buffer.from(String(b))
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)
}

const verifyInternalKey = (req) => {
  const expectedInternal = process.env.INTERNAL_SERVICE_KEY?.trim()
  const expectedAdmin = process.env.ADMIN_API_KEY?.trim()

  if (!expectedInternal && !expectedAdmin) return true

  const providedInternal = String(req.headers['x-internal-key'] || '').trim()
  const providedAdmin = String(req.headers['x-admin-key'] || '').trim()

  if (expectedAdmin && safeEqual(providedAdmin, expectedAdmin)) return true
  if (expectedInternal && safeEqual(providedInternal, expectedInternal)) {
    return true
  }

  return false
}

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const serializeSession = (doc) => {
  if (!doc) return null
  const s = doc.toObject ? doc.toObject() : doc
  const gameCode = s.metadata?.game_code || s.gid || null
  const gameId = s.metadata?.game_id || null

  return {
    ...s,
    sessionId: String(s._id),
    operatorId: s.partner_code,
    gameCode,
    gameId,
    gameName: s.metadata?.game_name || null,
    playerId: s.user_id || null,
    playerUsername: s.username || null,
    ...(s.session_token ? { sessionToken: s.session_token } : {}),
  }
}

const serializeSessionEvent = (doc) => {
  const e = doc.toObject ? doc.toObject() : doc
  return {
    ...e,
    createdAt: e.created_at || e.createdAt,
    event: e.event_type,
    eventId: e.event_data?.tranid || String(e._id),
    payload: e.event_data || {},
  }
}

const round2 = (value) => Math.round(Number(value || 0) * 100) / 100

const buildGameMatchFilter = (gameCode) => {
  const upper = String(gameCode || '').trim().toUpperCase()
  if (!upper) return {}
  return {
    $or: [{ game_code: upper }, { gid: upper }],
  }
}

const buildRoundResultExprFilter = (resultFilter) => {
  if (!resultFilter) return null

  const betExpr = { $toDouble: { $ifNull: ['$event_data.bet', 0] } }
  const winExpr = { $toDouble: { $ifNull: ['$event_data.win', 0] } }
  const ttypeExpr = { $toInt: { $ifNull: ['$event_data.ttype', 1] } }
  const isRefundExpr = {
    $or: [
      { $eq: [ttypeExpr, 2] },
      { $eq: ['$event_data.game_type', 'refund'] },
    ],
  }

  switch (resultFilter) {
    case 'DRAW':
      return {
        $expr: {
          $or: [
            isRefundExpr,
            { $and: [{ $gt: [betExpr, 0] }, { $eq: [winExpr, betExpr] }] },
          ],
        },
      }
    case 'WIN':
      return {
        $expr: {
          $and: [{ $not: [isRefundExpr] }, { $gt: [winExpr, betExpr] }],
        },
      }
    case 'LOSS':
      return {
        $expr: {
          $and: [
            { $not: [isRefundExpr] },
            { $gt: [betExpr, 0] },
            { $lt: [winExpr, betExpr] },
          ],
        },
      }
    case 'UNKNOWN':
      return {
        $expr: {
          $and: [
            { $not: [isRefundExpr] },
            { $lte: [winExpr, betExpr] },
            { $lte: [betExpr, 0] },
          ],
        },
      }
    default:
      return null
  }
}

const buildDateRangeFilter = (from, to, field = 'createdAt') => {
  const range = {}
  if (from) {
    const d = new Date(from)
    if (!Number.isNaN(d.getTime())) range.$gte = d
  }
  if (to) {
    const d = new Date(to)
    if (!Number.isNaN(d.getTime())) range.$lte = d
  }
  return Object.keys(range).length ? { [field]: range } : {}
}

const buildSessionFilter = ({ operatorId, status, gameCode, from, to }) => {
  const filter = {
    ...buildDateRangeFilter(from, to, 'createdAt'),
  }

  if (operatorId) {
    filter.partner_code = String(operatorId).trim().toUpperCase()
  }

  if (status) {
    filter.status = String(status).trim().toLowerCase()
  }

  if (gameCode) {
    const escaped = escapeRegex(String(gameCode).trim())
    const regex = new RegExp(`^${escaped}$`, 'i')
    filter.$or = [{ gid: regex }, { 'metadata.game_code': regex }]
  }

  return filter
}

export const listAdminSessions = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const filter = buildSessionFilter({
      operatorId: req.query.operatorId,
      status: req.query.status,
      gameCode: req.query.gameCode,
      from: req.query.from,
      to: req.query.to,
    })

    const [rows, total] = await Promise.all([
      PlayerSession.find(filter)
        .select('+session_token')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PlayerSession.countDocuments(filter),
    ])

    res.status(200).json({
      success: true,
      sessions: rows.map(serializeSession),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to list sessions',
    })
  }
}

export const trackAdminSession = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const token = String(req.query.sessionToken || '').trim()
    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'sessionToken query parameter is required',
      })
    }

    const query = mongoose.Types.ObjectId.isValid(token)
      ? { $or: [{ session_token: token }, { _id: token }] }
      : { session_token: token }

    const session = await PlayerSession.findOne(query)
      .select('+session_token')
      .lean()

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found for this token',
      })
    }

    res.status(200).json({
      success: true,
      session: serializeSession(session),
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to track session',
    })
  }
}

export const getAdminSessionById = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const { sessionId } = req.params
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid session ID',
      })
    }

    const [session, events] = await Promise.all([
      PlayerSession.findById(sessionId).select('+session_token').lean(),
      SessionEvent.find({ session_id: sessionId })
        .sort({ created_at: -1 })
        .lean(),
    ])

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found',
      })
    }

    res.status(200).json({
      success: true,
      session: serializeSession(session),
      events: events.map(serializeSessionEvent),
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to load session details',
    })
  }
}

const buildSessionStatsPayload = async ({
  operatorId,
  gameCode,
  from,
  to,
}) => {
  await ensureStatsReady()

  const statsMatch = {
    ...buildDayRangeFilter(from, to, 'date'),
    ...(operatorId
      ? { partner_code: String(operatorId).trim().toUpperCase() }
      : {}),
    ...buildGameMatchFilter(gameCode),
  }

  const [summaryRows, uniquePlayerRows, byPlayerRows] = await Promise.all([
    DailyStats.aggregate([
      { $match: statsMatch },
      {
        $group: {
          _id: null,
          totalSessions: { $sum: '$total_sessions' },
          createdSessions: { $sum: '$created_sessions' },
          activeSessions: { $sum: '$active_sessions' },
          closedSessions: { $sum: '$closed_sessions' },
          expiredSessions: { $sum: '$expired_sessions' },
          failedSessions: { $sum: '$failed_sessions' },
          totalRounds: { $sum: '$total_rounds' },
          wins: { $sum: '$wins' },
          losses: { $sum: '$losses' },
          draws: { $sum: '$draws' },
          unknown: { $sum: '$unknown' },
          totalBet: { $sum: '$total_bet' },
          totalPayout: { $sum: '$total_payout' },
        },
      },
    ]),
    DailyPlayerStats.aggregate([
      {
        $match: {
          ...statsMatch,
          user_id: { $nin: [null, ''] },
        },
      },
      { $group: { _id: '$user_id' } },
      { $count: 'count' },
    ]),
    DailyPlayerStats.aggregate([
      {
        $match: {
          $and: [
            statsMatch,
            {
              $or: [
                { total_rounds: { $gt: 0 } },
                { refund_count: { $gt: 0 } },
              ],
            },
          ],
        },
      },
      { $sort: { last_active_at: 1 } },
      {
        $group: {
          _id: '$player_key',
          playerUsername: { $last: '$username' },
          totalRounds: { $sum: '$total_rounds' },
          wins: { $sum: '$wins' },
          losses: { $sum: '$losses' },
          draws: { $sum: '$draws' },
          totalBet: { $sum: '$total_bet' },
          totalPayout: { $sum: '$total_payout' },
        },
      },
    ]),
  ])

  const summaryDoc = summaryRows[0] || {}
  const uniquePlayers = Number(uniquePlayerRows[0]?.count || 0)

  const byPlayer = byPlayerRows
    .map((p) => {
      const totalBet = round2(p.totalBet)
      const totalPayout = round2(p.totalPayout)
      return {
        playerId: p._id || 'unknown',
        playerUsername: p.playerUsername || p._id || 'unknown',
        totalRounds: Number(p.totalRounds || 0),
        wins: Number(p.wins || 0),
        losses: Number(p.losses || 0),
        draws: Number(p.draws || 0),
        totalBet,
        totalPayout,
        netPayout: round2(totalPayout - totalBet),
      }
    })
    .sort((a, b) => b.totalBet - a.totalBet || b.totalRounds - a.totalRounds)

  return {
    summary: {
      totalSessions: Number(summaryDoc.totalSessions || 0),
      activeSessions: Number(summaryDoc.activeSessions || 0),
      createdSessions: Number(summaryDoc.createdSessions || 0),
      closedSessions: Number(summaryDoc.closedSessions || 0),
      expiredSessions: Number(summaryDoc.expiredSessions || 0),
      failedSessions: Number(summaryDoc.failedSessions || 0),
      uniquePlayers,
      totalRounds: Number(summaryDoc.totalRounds || 0),
      wins: Number(summaryDoc.wins || 0),
      losses: Number(summaryDoc.losses || 0),
      draws: Number(summaryDoc.draws || 0),
      unknown: Number(summaryDoc.unknown || 0),
      totalBet: round2(summaryDoc.totalBet),
      totalPayout: round2(summaryDoc.totalPayout),
    },
    byPlayer,
  }
}

export const getAdminSessionStats = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const stats = await buildSessionStatsPayload({
      operatorId: req.query.operatorId,
      gameCode: req.query.gameCode,
      from: req.query.from,
      to: req.query.to,
    })

    res.status(200).json({
      success: true,
      ...stats,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to compute session stats',
    })
  }
}

export const getAdminRoundEvents = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const resultFilter = req.query.result
      ? String(req.query.result).trim().toUpperCase()
      : ''

    const eventFilter = {
      event_type: 'callback_received',
      'event_data.opType': 2052,
      ...buildDateRangeFilter(req.query.from, req.query.to, 'created_at'),
    }

    if (req.query.operatorId) {
      eventFilter['event_data.partner_code'] = String(req.query.operatorId)
        .trim()
        .toUpperCase()
    }

    if (req.query.gameCode) {
      const escaped = escapeRegex(String(req.query.gameCode).trim())
      const regex = new RegExp(`^${escaped}$`, 'i')
      const matchingSessions = await PlayerSession.find({
        $or: [{ gid: regex }, { 'metadata.game_code': regex }],
      })
        .select('_id')
        .lean()
      const sessionIds = matchingSessions.map((s) => s._id)
      eventFilter.$or = [
        { 'event_data.gid': regex },
        { 'event_data.game_code': regex },
        ...(sessionIds.length ? [{ session_id: { $in: sessionIds } }] : []),
      ]
    }

    const resultExpr = buildRoundResultExprFilter(resultFilter)
    if (resultExpr) {
      eventFilter.$and = [resultExpr]
    }

    const [rawEvents, total] = await Promise.all([
      SessionEvent.find(eventFilter)
        .sort({ created_at: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SessionEvent.countDocuments(eventFilter),
    ])

    const sessionIds = Array.from(
      new Set(rawEvents.map((e) => String(e.session_id)))
    )
    const sessions = sessionIds.length
      ? await PlayerSession.find({ _id: { $in: sessionIds } })
          .select('user_id username partner_code gid currency metadata')
          .lean()
      : []

    const sessionMap = new Map(sessions.map((s) => [String(s._id), s]))

    const events = rawEvents.map((ev) => {
      const data = ev.event_data || {}
      const sess = sessionMap.get(String(ev.session_id))
      const result = classifyRoundResult(data)
      return {
        _id: ev._id,
        createdAt: ev.created_at,
        playerUsername: data.username || sess?.username || '—',
        playerId: data.user_id || sess?.user_id || '—',
        gameCode:
          data.gid ||
          data.game_code ||
          sess?.metadata?.game_code ||
          sess?.gid ||
          '—',
        operatorId: data.partner_code || sess?.partner_code || '—',
        result,
        betAmount: Number(data.bet || 0),
        payout: Number(data.win || 0),
        currency: data.currency || sess?.currency || 'INR',
        roundId: data.roundid || data.tranid || '—',
        sessionId: String(ev.session_id),
        payload: data,
      }
    })

    const totalPages = Math.max(1, Math.ceil(total / limit))

    res.status(200).json({
      success: true,
      events,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to load round events',
    })
  }
}

export const getAdminPlayers = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    await ensureStatsReady()

    const match = {}
    if (req.query.operatorId) {
      match.partner_code = String(req.query.operatorId).trim().toUpperCase()
    }
    if (req.query.search) {
      const escaped = escapeRegex(String(req.query.search).trim())
      const regex = new RegExp(escaped, 'i')
      match.$or = [{ username: regex }, { user_id: regex }]
    }

    const playerRows = await PlayerStats.find(match)
      .sort({ last_active_at: -1 })
      .lean()

    const players = playerRows.map((p) => {
      const lastGame =
        p.last_game_name && (p.last_game_code || p.last_gid)
          ? `${p.last_game_name} (${p.last_game_code || p.last_gid})`
          : p.last_game_name || p.last_game_code || p.last_gid || '—'

      return {
        id: p.user_id || p.username || p.player_key,
        playerKey: p.player_key,
        userId: p.user_id || null,
        name: p.username || p.user_id || '—',
        operator: p.partner_code,
        game: lastGame,
        currency: p.currency || 'INR',
        balance: p.has_balance ? p.last_balance ?? 0 : 0,
        hasBalance: Boolean(p.has_balance),
        totalSessions: Number(p.total_sessions || 0),
        activeSessions: Number(p.active_sessions || 0),
        totalRounds: Number(p.total_rounds || 0),
        totalBet: round2(p.total_bet),
        totalPayout: round2(p.total_payout),
        netProfit: round2(Number(p.total_payout || 0) - Number(p.total_bet || 0)),
        status:
          Number(p.active_sessions || 0) > 0
            ? 'active'
            : p.last_status || 'inactive',
        joinedAt: p.joined_at,
        lastActiveAt: p.last_active_at,
        lastSessionId: p.last_session_id ? String(p.last_session_id) : null,
      }
    })

    res.status(200).json({
      success: true,
      count: players.length,
      players,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to load players',
    })
  }
}

const queryGroupedRounds = async ({
  operatorId,
  operatorIds,
  gameCode,
  playerSessionIds,
  playerIdentityValues,
  from,
  to,
  q = '',
  resultFilter = '',
  gameTypeFilter = '',
  page = 1,
  limit = 20,
}) => {
  const andClauses = []
  const eventFilter = {
    event_type: 'callback_received',
    'event_data.opType': 2052,
    ...buildDateRangeFilter(from, to, 'created_at'),
  }

  if (operatorId) {
    eventFilter['event_data.partner_code'] = String(operatorId)
      .trim()
      .toUpperCase()
  } else if (Array.isArray(operatorIds) && operatorIds.length > 0) {
    eventFilter['event_data.partner_code'] = { $in: operatorIds }
  }

  if (gameCode) {
    const escaped = escapeRegex(String(gameCode).trim())
    const regex = new RegExp(`^${escaped}$`, 'i')
    const matchingSessions = await PlayerSession.find({
      $or: [{ gid: regex }, { 'metadata.game_code': regex }],
    })
      .select('_id')
      .lean()
    const sessionIds = matchingSessions.map((s) => s._id)
    andClauses.push({
      $or: [
        { 'event_data.gid': regex },
        { 'event_data.game_code': regex },
        ...(sessionIds.length ? [{ session_id: { $in: sessionIds } }] : []),
      ],
    })
  }

  if (
    (Array.isArray(playerSessionIds) && playerSessionIds.length > 0) ||
    (Array.isArray(playerIdentityValues) && playerIdentityValues.length > 0)
  ) {
    const playerOr = []
    if (Array.isArray(playerSessionIds) && playerSessionIds.length > 0) {
      playerOr.push({ session_id: { $in: playerSessionIds } })
    }
    if (Array.isArray(playerIdentityValues) && playerIdentityValues.length > 0) {
      playerOr.push(
        { 'event_data.user_id': { $in: playerIdentityValues } },
        { 'event_data.username': { $in: playerIdentityValues } }
      )
    }
    if (playerOr.length > 0) {
      andClauses.push({ $or: playerOr })
    }
  }

  if (andClauses.length > 0) {
    eventFilter.$and = andClauses
  }

  const rawEvents = await SessionEvent.find(eventFilter)
    .sort({ created_at: -1 })
    .lean()

  const sessionIds = Array.from(
    new Set(rawEvents.map((e) => String(e.session_id)))
  )
  const sessions = sessionIds.length
    ? await PlayerSession.find({ _id: { $in: sessionIds } })
        .select('user_id username partner_code gid currency metadata')
        .lean()
    : []

  const sessionMap = new Map(sessions.map((s) => [String(s._id), s]))
  const roundsMap = new Map()

  for (const ev of rawEvents) {
    const data = ev.event_data || {}
    const sess = sessionMap.get(String(ev.session_id))
    const rawRoundId =
      data.roundid !== undefined &&
      data.roundid !== null &&
      String(data.roundid).trim() !== ''
        ? String(data.roundid).trim()
        : null

    const partnerForRound =
      data.partner_code || sess?.partner_code || ''
    const playerForRound =
      sess?.user_id || data.user_id || String(ev.session_id)
    const roundKey = rawRoundId
      ? `${partnerForRound}:${playerForRound}:${rawRoundId}`
      : `${ev.session_id}:tran:${data.tranid || ev._id}`

    if (!roundsMap.has(roundKey)) {
      roundsMap.set(roundKey, {
        roundKey,
        roundId: rawRoundId || String(data.tranid || ev._id),
        hasExplicitRoundId: Boolean(rawRoundId),
        sessionId: String(ev.session_id),
        operatorId: data.partner_code || sess?.partner_code || '—',
        gameCode:
          sess?.metadata?.game_code ||
          data.game_code ||
          sess?.gid ||
          data.gid ||
          '—',
        gameName: sess?.metadata?.game_name || data.game_name || null,
        gid: data.gid || sess?.gid || null,
        playerId: sess?.user_id || data.user_id || '—',
        playerUsername: sess?.username || data.username || '—',
        currency: sess?.currency || data.currency || 'INR',
        gameTypesSet: new Set(),
        betAmount: 0,
        payout: 0,
        refundAmount: 0,
        successCount: 0,
        failedCount: 0,
        latestBalance: null,
        latestBalanceAt: 0,
        startedAt: ev.created_at,
        endedAt: ev.created_at,
        transactions: [],
      })
    }

    const round = roundsMap.get(roundKey)
    const bet = Number(data.bet || 0)
    const win = Number(data.win || 0)
    const ttype = Number(data.ttype || 1)
    const gameType = String(data.game_type || 'spin').toLowerCase()
    const isOk = data.status === true
    const isRefund = ttype === 2 || gameType === 'refund'

    round.gameTypesSet.add(gameType)

    if (new Date(ev.created_at) < new Date(round.startedAt)) {
      round.startedAt = ev.created_at
    }
    if (new Date(ev.created_at) > new Date(round.endedAt)) {
      round.endedAt = ev.created_at
    }

    if (isOk) {
      round.successCount += 1
      if (isRefund) {
        round.refundAmount += bet
      } else {
        round.betAmount += bet
        round.payout += win
      }
      if (typeof data.balance === 'number') {
        const ts = new Date(ev.created_at).getTime()
        if (ts >= round.latestBalanceAt) {
          round.latestBalanceAt = ts
          round.latestBalance = data.balance
        }
      }
    } else {
      round.failedCount += 1
    }

    round.transactions.push({
      _id: String(ev._id),
      tranid: data.tranid || String(ev._id),
      gameType,
      ttype,
      bet,
      win,
      balance: typeof data.balance === 'number' ? data.balance : null,
      status: isOk,
      error: data.error || null,
      createdAt: ev.created_at,
      payload: data,
    })
  }

  const rounds = Array.from(roundsMap.values())
    .map((r) => {
      const effectiveBet = Math.max(0, r.betAmount - r.refundAmount)
      let result = 'UNKNOWN'
      if (r.successCount === 0 && r.failedCount > 0) {
        result = 'FAILED'
      } else if (r.refundAmount > 0 && effectiveBet === 0 && r.payout === 0) {
        result = 'REFUND'
      } else if (r.payout > effectiveBet) {
        result = 'WIN'
      } else if (effectiveBet > 0 && r.payout < effectiveBet) {
        result = 'LOSS'
      } else if (effectiveBet > 0 && r.payout === effectiveBet) {
        result = 'DRAW'
      }

      const transactions = [...r.transactions].sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
      )

      return {
        roundKey: r.roundKey,
        roundId: r.roundId,
        sessionId: r.sessionId,
        operatorId: r.operatorId,
        gameCode: r.gameCode,
        gameName: r.gameName,
        gid: r.gid,
        playerId: r.playerId,
        playerUsername: r.playerUsername,
        currency: r.currency,
        gameTypes: Array.from(r.gameTypesSet),
        betAmount: Math.round(effectiveBet * 100) / 100,
        grossBet: Math.round(r.betAmount * 100) / 100,
        refundAmount: Math.round(r.refundAmount * 100) / 100,
        payout: Math.round(r.payout * 100) / 100,
        netAmount: Math.round((r.payout - effectiveBet) * 100) / 100,
        latestBalance: r.latestBalance,
        result,
        hasError: r.failedCount > 0,
        transactionCount: transactions.length,
        startedAt: r.startedAt,
        endedAt: r.endedAt,
        createdAt: r.endedAt,
        transactions,
      }
    })
    .filter((r) => {
      if (resultFilter && r.result !== resultFilter) return false
      if (gameTypeFilter && !r.gameTypes.includes(gameTypeFilter)) return false
      if (q) {
        const haystacks = [
          r.roundId,
          r.sessionId,
          r.playerUsername,
          r.playerId,
          r.gameCode,
          r.gameName,
          r.operatorId,
          ...r.transactions.map((t) => t.tranid),
        ]
          .filter(Boolean)
          .map((v) => String(v).toLowerCase())

        if (!haystacks.some((v) => v.includes(q))) return false
      }
      return true
    })
    .sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt))

  let wins = 0
  let losses = 0
  let draws = 0
  let refunds = 0
  let failed = 0
  let totalBet = 0
  let totalPayout = 0

  for (const r of rounds) {
    totalBet += r.betAmount
    totalPayout += r.payout
    if (r.result === 'WIN') wins += 1
    else if (r.result === 'LOSS') losses += 1
    else if (r.result === 'DRAW') draws += 1
    else if (r.result === 'REFUND') refunds += 1
    else if (r.result === 'FAILED') failed += 1
  }

  const total = rounds.length
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const paged = rounds.slice((page - 1) * limit, page * limit)

  return {
    rounds: paged,
    summary: {
      totalRounds: total,
      wins,
      losses,
      draws,
      refunds,
      failed,
      totalBet: Math.round(totalBet * 100) / 100,
      totalPayout: Math.round(totalPayout * 100) / 100,
      net: Math.round((totalPayout - totalBet) * 100) / 100,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  }
}

export const getAdminPlayerHistory = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    await ensureStatsReady()

    const identifier = String(
      req.query.playerKey || req.query.playerId || req.query.q || ''
    ).trim()
    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: 'playerKey or playerId query parameter is required',
      })
    }

    const operatorId = req.query.operatorId
      ? String(req.query.operatorId).trim().toUpperCase()
      : ''
    const gameCode = req.query.gameCode
      ? String(req.query.gameCode).trim().toUpperCase()
      : ''
    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const resultFilter = req.query.result
      ? String(req.query.result).trim().toUpperCase()
      : ''
    const gameTypeFilter = req.query.gameType
      ? String(req.query.gameType).trim().toLowerCase()
      : ''

    const playerLookup = {
      ...(operatorId ? { partner_code: operatorId } : {}),
      $or: [
        { player_key: identifier },
        { user_id: identifier },
        { username: identifier },
      ],
    }

    const playerDocs = await PlayerStats.find(playerLookup)
      .sort({ last_active_at: -1 })
      .lean()

    if (playerDocs.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Player not found',
      })
    }

    const primaryPlayer = playerDocs[0]
    const matchedKeys = Array.from(
      new Set(playerDocs.map((p) => p.player_key).filter(Boolean))
    )
    const matchedPartners = Array.from(
      new Set(playerDocs.map((p) => p.partner_code).filter(Boolean))
    )
    const identityValues = Array.from(
      new Set(
        playerDocs
          .flatMap((p) => [p.player_key, p.user_id, p.username])
          .filter(Boolean)
      )
    )

    const dayFilter = buildDayRangeFilter(req.query.from, req.query.to, 'date')
    const baseDailyMatch = {
      partner_code: { $in: matchedPartners },
      player_key: { $in: matchedKeys },
      ...dayFilter,
    }

    const matchingSessions = await PlayerSession.find({
      partner_code: { $in: matchedPartners },
      $or: [
        { user_id: { $in: identityValues } },
        { username: { $in: identityValues } },
      ],
    })
      .select('_id')
      .lean()
    const playerSessionIds = matchingSessions.map((s) => s._id)

    const [facetRes, roundsData] = await Promise.all([
      DailyPlayerStats.aggregate([
        { $match: baseDailyMatch },
        {
          $facet: {
            overall: [
              {
                $group: {
                  _id: null,
                  totalSessions: { $sum: '$total_sessions' },
                  closedSessions: { $sum: '$closed_sessions' },
                  expiredSessions: { $sum: '$expired_sessions' },
                  failedSessions: { $sum: '$failed_sessions' },
                  totalRounds: { $sum: '$total_rounds' },
                  wins: { $sum: '$wins' },
                  losses: { $sum: '$losses' },
                  draws: { $sum: '$draws' },
                  refundCount: { $sum: '$refund_count' },
                  grossBet: { $sum: '$gross_bet' },
                  refundAmount: { $sum: '$refund_amount' },
                  totalBet: { $sum: '$total_bet' },
                  totalPayout: { $sum: '$total_payout' },
                  ggr: { $sum: '$ggr' },
                },
              },
            ],
            byGame: [
              { $match: { game_code: { $ne: UNASSIGNED_GAME_CODE } } },
              {
                $group: {
                  _id: '$game_code',
                  gid: { $max: '$gid' },
                  totalSessions: { $sum: '$total_sessions' },
                  totalRounds: { $sum: '$total_rounds' },
                  wins: { $sum: '$wins' },
                  losses: { $sum: '$losses' },
                  draws: { $sum: '$draws' },
                  refundCount: { $sum: '$refund_count' },
                  grossBet: { $sum: '$gross_bet' },
                  refundAmount: { $sum: '$refund_amount' },
                  totalBet: { $sum: '$total_bet' },
                  totalPayout: { $sum: '$total_payout' },
                  ggr: { $sum: '$ggr' },
                  lastActiveAt: { $max: '$last_active_at' },
                },
              },
              { $sort: { totalBet: -1, totalRounds: -1 } },
            ],
            byDay: [
              {
                $group: {
                  _id: '$date',
                  totalBet: { $sum: '$total_bet' },
                  totalPayout: { $sum: '$total_payout' },
                  totalRounds: { $sum: '$total_rounds' },
                  wins: { $sum: '$wins' },
                  losses: { $sum: '$losses' },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),
      queryGroupedRounds({
        operatorId: operatorId || undefined,
        operatorIds: operatorId ? undefined : matchedPartners,
        gameCode: gameCode || undefined,
        playerSessionIds,
        playerIdentityValues: identityValues,
        from: req.query.from,
        to: req.query.to,
        resultFilter,
        gameTypeFilter,
        page,
        limit,
      }),
    ])

    const facets = facetRes[0] || {}
    const overallDoc = facets.overall?.[0] || {}
    const rawByGame = facets.byGame || []
    const rawByDay = facets.byDay || []

    const hasDateFilter = Boolean(req.query.from || req.query.to)
    const fallbackBet = hasDateFilter
      ? 0
      : playerDocs.reduce((sum, p) => sum + Number(p.total_bet || 0), 0)
    const fallbackPayout = hasDateFilter
      ? 0
      : playerDocs.reduce((sum, p) => sum + Number(p.total_payout || 0), 0)
    const fallbackRounds = hasDateFilter
      ? 0
      : playerDocs.reduce((sum, p) => sum + Number(p.total_rounds || 0), 0)
    const fallbackSessions = hasDateFilter
      ? 0
      : playerDocs.reduce((sum, p) => sum + Number(p.total_sessions || 0), 0)

    const overallBet = round2(overallDoc.totalBet ?? fallbackBet)
    const overallPayout = round2(overallDoc.totalPayout ?? fallbackPayout)
    const overallRounds = Number(overallDoc.totalRounds ?? fallbackRounds)
    const overallWins = Number(overallDoc.wins || 0)
    const overallLosses = Number(overallDoc.losses || 0)
    const overallDraws = Number(overallDoc.draws || 0)
    const activeSessions = playerDocs.reduce(
      (sum, p) => sum + Number(p.active_sessions || 0),
      0
    )

    const byGame = rawByGame.map((g) => {
      const totalBet = round2(g.totalBet)
      const totalPayout = round2(g.totalPayout)
      const totalRounds = Number(g.totalRounds || 0)
      const wins = Number(g.wins || 0)
      const losses = Number(g.losses || 0)
      const draws = Number(g.draws || 0)

      return {
        gameCode: g._id,
        gid: g.gid || g._id,
        totalSessions: Number(g.totalSessions || 0),
        totalRounds,
        wins,
        losses,
        draws,
        refundCount: Number(g.refundCount || 0),
        grossBet: round2(g.grossBet),
        refundAmount: round2(g.refundAmount),
        totalBet,
        totalPayout,
        netProfit: round2(totalPayout - totalBet),
        operatorGgr: round2(totalBet - totalPayout),
        winRate: totalRounds > 0 ? round2((wins / totalRounds) * 100) : 0,
        payoutRatio: totalBet > 0 ? round2((totalPayout / totalBet) * 100) : 0,
        betSharePct: overallBet > 0 ? round2((totalBet / overallBet) * 100) : 0,
        lastActiveAt: g.lastActiveAt || null,
      }
    })

    const byDay = rawByDay.map((d) => {
      const totalBet = round2(d.totalBet)
      const totalPayout = round2(d.totalPayout)
      return {
        date: d._id,
        label: formatChartDateLabel(d._id),
        totalBet,
        totalPayout,
        netProfit: round2(totalPayout - totalBet),
        totalRounds: Number(d.totalRounds || 0),
        wins: Number(d.wins || 0),
        losses: Number(d.losses || 0),
      }
    })

    const oldestJoinedAt = playerDocs.reduce((earliest, doc) => {
      if (!doc.joined_at) return earliest
      if (!earliest) return doc.joined_at
      return new Date(doc.joined_at) < new Date(earliest)
        ? doc.joined_at
        : earliest
    }, null)

    return res.status(200).json({
      success: true,
      player: {
        id: primaryPlayer.user_id || primaryPlayer.username || primaryPlayer.player_key,
        playerKey: primaryPlayer.player_key,
        userId: primaryPlayer.user_id || null,
        username: primaryPlayer.username || primaryPlayer.player_key,
        operator: primaryPlayer.partner_code,
        operators: matchedPartners,
        currency: primaryPlayer.currency || 'INR',
        hasBalance: Boolean(primaryPlayer.has_balance),
        balance: primaryPlayer.has_balance
          ? round2(primaryPlayer.last_balance ?? 0)
          : 0,
        lastBalanceAt: primaryPlayer.last_balance_at || null,
        status:
          activeSessions > 0 ? 'active' : primaryPlayer.last_status || 'inactive',
        lastGameName: primaryPlayer.last_game_name || null,
        lastGameCode: primaryPlayer.last_game_code || primaryPlayer.last_gid || null,
        lastSessionId: primaryPlayer.last_session_id
          ? String(primaryPlayer.last_session_id)
          : null,
        joinedAt: oldestJoinedAt || primaryPlayer.joined_at,
        lastActiveAt: primaryPlayer.last_active_at,
      },
      overall: {
        totalSessions: Number(overallDoc.totalSessions ?? fallbackSessions),
        activeSessions,
        closedSessions: Number(overallDoc.closedSessions || 0),
        expiredSessions: Number(overallDoc.expiredSessions || 0),
        failedSessions: Number(overallDoc.failedSessions || 0),
        gamesPlayed: byGame.length,
        totalRounds: overallRounds,
        wins: overallWins,
        losses: overallLosses,
        draws: overallDraws,
        refundCount: Number(overallDoc.refundCount || 0),
        grossBet: round2(overallDoc.grossBet ?? overallBet),
        refundAmount: round2(overallDoc.refundAmount || 0),
        totalBet: overallBet,
        totalPayout: overallPayout,
        netProfit: round2(overallPayout - overallBet),
        operatorGgr: round2(overallBet - overallPayout),
        winRate:
          overallRounds > 0 ? round2((overallWins / overallRounds) * 100) : 0,
        payoutRatio:
          overallBet > 0 ? round2((overallPayout / overallBet) * 100) : 0,
      },
      byGame,
      byDay,
      rounds: roundsData.rounds,
      roundSummary: roundsData.summary,
      pagination: roundsData.pagination,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load player history',
    })
  }
}

export const getAdminRounds = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const page = Math.max(1, Number(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20))
    const q = String(req.query.q || '').trim().toLowerCase()
    const resultFilter = req.query.result
      ? String(req.query.result).trim().toUpperCase()
      : ''
    const gameTypeFilter = req.query.gameType
      ? String(req.query.gameType).trim().toLowerCase()
      : ''

    const data = await queryGroupedRounds({
      operatorId: req.query.operatorId,
      gameCode: req.query.gameCode,
      from: req.query.from,
      to: req.query.to,
      q,
      resultFilter,
      gameTypeFilter,
      page,
      limit,
    })

    res.status(200).json({
      success: true,
      ...data,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to load rounds',
    })
  }
}

export const getAdminRevenue = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    await ensureStatsReady()

    const baseMatch = {
      ...buildDayRangeFilter(req.query.from, req.query.to, 'date'),
    }

    if (req.query.operatorId) {
      baseMatch.partner_code = String(req.query.operatorId)
        .trim()
        .toUpperCase()
    }

    const activeRoundMatch = {
      $or: [{ total_rounds: { $gt: 0 } }, { refund_count: { $gt: 0 } }],
    }

    const todayKey = getReportingDayKey(new Date())
    const cur30Start = shiftDayKey(todayKey, -29)
    const prev30Start = shiftDayKey(todayKey, -59)

    const [statsFacetRes, playerFacetRes] = await Promise.all([
      DailyStats.aggregate([
        { $match: { ...baseMatch, ...activeRoundMatch } },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  totalBet: { $sum: '$total_bet' },
                  totalPayout: { $sum: '$total_payout' },
                  totalRounds: { $sum: '$total_rounds' },
                  current30dRev: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $gte: ['$date', cur30Start] },
                            { $lte: ['$date', todayKey] },
                          ],
                        },
                        '$ggr',
                        0,
                      ],
                    },
                  },
                  prev30dRev: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $gte: ['$date', prev30Start] },
                            { $lt: ['$date', cur30Start] },
                          ],
                        },
                        '$ggr',
                        0,
                      ],
                    },
                  },
                },
              },
            ],
            byOperator: [
              {
                $group: {
                  _id: '$partner_code',
                  totalBet: { $sum: '$total_bet' },
                  totalPayout: { $sum: '$total_payout' },
                  revenue: { $sum: '$ggr' },
                  rounds: { $sum: '$total_rounds' },
                },
              },
            ],
            byGame: [
              { $match: { game_code: { $ne: UNASSIGNED_GAME_CODE } } },
              {
                $group: {
                  _id: '$game_code',
                  name: { $max: '$game_name' },
                  bets: { $sum: '$total_bet' },
                  payouts: { $sum: '$total_payout' },
                  revenue: { $sum: '$ggr' },
                  rounds: { $sum: '$total_rounds' },
                },
              },
            ],
            byDay: [
              {
                $group: {
                  _id: '$date',
                  bets: { $sum: '$total_bet' },
                  payouts: { $sum: '$total_payout' },
                  value: { $sum: '$ggr' },
                  rounds: { $sum: '$total_rounds' },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),
      DailyPlayerStats.aggregate([
        { $match: { ...baseMatch, ...activeRoundMatch } },
        {
          $facet: {
            byOperator: [
              {
                $group: {
                  _id: {
                    partner_code: '$partner_code',
                    player_key: '$player_key',
                  },
                },
              },
              {
                $group: {
                  _id: '$_id.partner_code',
                  players: { $sum: 1 },
                },
              },
            ],
            byGame: [
              { $match: { game_code: { $ne: UNASSIGNED_GAME_CODE } } },
              {
                $group: {
                  _id: {
                    game_code: '$game_code',
                    player_key: '$player_key',
                  },
                },
              },
              {
                $group: {
                  _id: '$_id.game_code',
                  players: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]),
    ])

    const statsFacet = statsFacetRes[0] || {}
    const playerFacet = playerFacetRes[0] || {}

    const totalsDoc = statsFacet.totals?.[0] || {}
    const totalBet = Number(totalsDoc.totalBet || 0)
    const totalPayout = Number(totalsDoc.totalPayout || 0)
    const totalRounds = Number(totalsDoc.totalRounds || 0)
    const current30dRev = Number(totalsDoc.current30dRev || 0)
    const prev30dRev = Number(totalsDoc.prev30dRev || 0)

    const totalRevenue = round2(totalBet - totalPayout)
    const roundedBet = round2(totalBet)
    const roundedPayout = round2(totalPayout)

    const monthlyGrowth =
      prev30dRev !== 0
        ? Math.round(
            ((current30dRev - prev30dRev) / Math.abs(prev30dRev)) * 1000
          ) / 10
        : current30dRev > 0
          ? 100
          : 0

    const operatorPlayersMap = new Map(
      (playerFacet.byOperator || []).map((row) => [row._id, row.players])
    )
    const gamePlayersMap = new Map(
      (playerFacet.byGame || []).map((row) => [row._id, row.players])
    )

    const byOperatorRaw = statsFacet.byOperator || []
    const totalAbsOpRev =
      byOperatorRaw.reduce((sum, o) => sum + Math.max(0, o.revenue || 0), 0) ||
      1

    const byOperator = byOperatorRaw
      .map((o) => {
        const bet = round2(o.totalBet)
        const payout = round2(o.totalPayout)
        const rev = round2(o.revenue)
        return {
          operatorId: o._id,
          totalBet: bet,
          totalPayout: payout,
          revenue: rev,
          rtp: bet > 0 ? Math.round((payout / bet) * 10000) / 100 : 0,
          rounds: Number(o.rounds || 0),
          players: Number(operatorPlayersMap.get(o._id) || 0),
          share:
            rev > 0 ? Math.round((rev / totalAbsOpRev) * 1000) / 10 : 0,
        }
      })
      .sort((a, b) => b.revenue - a.revenue || b.totalBet - a.totalBet)

    const allGames = [...(statsFacet.byGame || [])].sort(
      (a, b) =>
        (b.revenue || 0) - (a.revenue || 0) || (b.bets || 0) - (a.bets || 0)
    )

    const positiveGameRevSum = allGames
      .slice(0, 5)
      .reduce((sum, g) => sum + Math.max(0, g.revenue || 0), 0)
    const shareDenominator =
      positiveGameRevSum > 0
        ? positiveGameRevSum
        : allGames
            .slice(0, 5)
            .reduce((sum, g) => sum + Math.max(0, g.bets || 0), 0) || 1

    const totalAbsGameRev =
      allGames.reduce((sum, g) => sum + Math.max(0, g.revenue || 0), 0) || 1

    const byGame = allGames.map((g) => {
      const bets = round2(g.bets)
      const payouts = round2(g.payouts)
      const revenue = round2(g.revenue)
      return {
        name: g.name || g._id,
        code: g._id,
        bets,
        payouts,
        revenue,
        rounds: Number(g.rounds || 0),
        players: Number(gamePlayersMap.get(g._id) || 0),
        rtp: bets > 0 ? Math.round((payouts / bets) * 10000) / 100 : 0,
        share:
          revenue > 0
            ? Math.round((revenue / totalAbsGameRev) * 1000) / 10
            : 0,
      }
    })

    const topGames = allGames.slice(0, 5).map((g) => {
      const basis =
        positiveGameRevSum > 0
          ? Math.max(0, g.revenue || 0)
          : Math.max(0, g.bets || 0)
      return {
        name: g.name || g._id,
        code: g._id,
        bets: round2(g.bets),
        payouts: round2(g.payouts),
        revenue: round2(g.revenue),
        rounds: Number(g.rounds || 0),
        percentage: Math.round((basis / shareDenominator) * 100),
      }
    })

    const revenueChart = (statsFacet.byDay || []).map((d) => ({
      date: formatChartDateLabel(d._id),
      isoDate: d._id,
      value: round2(d.value),
      bets: round2(d.bets),
      payouts: round2(d.payouts),
      rounds: Number(d.rounds || 0),
    }))

    res.status(200).json({
      success: true,
      stats: {
        totalRevenue,
        operatorRevenue: totalRevenue,
        gameRevenue: totalRevenue,
        totalBet: roundedBet,
        totalPayout: roundedPayout,
        totalRounds,
        activeOperators: byOperator.length,
        rtp:
          roundedBet > 0
            ? Math.round((roundedPayout / roundedBet) * 10000) / 100
            : 0,
        monthlyGrowth,
        trends: {
          totalRevenue: monthlyGrowth,
          monthlyGrowth,
          operatorRevenue: monthlyGrowth,
          gameRevenue: monthlyGrowth,
        },
      },
      revenueChart,
      byOperator,
      byGame,
      topGames,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to compute revenue stats',
    })
  }
}

export const syncAdminStats = async (req, res) => {
  try {
    if (!verifyInternalKey(req)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized internal request',
      })
    }

    const reconcileAll = Boolean(
      req.body?.reconcileAll || req.query?.reconcileAll === 'true'
    )
    const result = await runStatsMaintenance({ reconcileAll })
    res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to sync stats',
    })
  }
}
