import crypto from 'crypto'
import mongoose from 'mongoose'
import PlayerSession from '../model/playerSession.js'
import SessionEvent from '../model/sessionEvent.js'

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

const classifyRoundResult = (eventData = {}) => {
  const bet = Number(eventData.bet || 0)
  const win = Number(eventData.win || 0)
  const ttype = Number(eventData.ttype || 1)

  if (ttype === 2 || eventData.game_type === 'refund') return 'DRAW'
  if (win > bet) return 'WIN'
  if (bet > 0 && win < bet) return 'LOSS'
  if (bet > 0 && win === bet) return 'DRAW'
  return 'UNKNOWN'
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
  const sessionFilter = buildSessionFilter({
    operatorId,
    gameCode,
    from,
    to,
  })

  const [sessionStatusGroups, distinctPlayers, matchingSessions] =
    await Promise.all([
      PlayerSession.aggregate([
        { $match: sessionFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      PlayerSession.distinct('user_id', {
        ...sessionFilter,
        user_id: { $nin: [null, ''] },
      }),
      gameCode || operatorId
        ? PlayerSession.find(sessionFilter)
            .select('_id user_id username partner_code gid metadata currency')
            .lean()
        : Promise.resolve([]),
    ])

  const statusCounts = {
    created: 0,
    active: 0,
    closed: 0,
    expired: 0,
    failed: 0,
  }
  let totalSessions = 0
  for (const grp of sessionStatusGroups) {
    const key = String(grp._id || '').toLowerCase()
    if (key in statusCounts) statusCounts[key] = grp.count
    totalSessions += grp.count
  }

  const eventFilter = {
    event_type: 'callback_received',
    'event_data.opType': 2052,
    'event_data.status': true,
    ...buildDateRangeFilter(from, to, 'created_at'),
  }

  if (operatorId) {
    eventFilter['event_data.partner_code'] = String(operatorId)
      .trim()
      .toUpperCase()
  }

  if (gameCode) {
    const escaped = escapeRegex(String(gameCode).trim())
    const regex = new RegExp(`^${escaped}$`, 'i')
    const sessionIds = matchingSessions.map((s) => s._id)
    eventFilter.$or = [
      { 'event_data.gid': regex },
      ...(sessionIds.length ? [{ session_id: { $in: sessionIds } }] : []),
    ]
  }

  const transferEvents = await SessionEvent.find(eventFilter)
    .sort({ created_at: -1 })
    .lean()

  const sessionIdsNeeded = Array.from(
    new Set(transferEvents.map((e) => String(e.session_id)))
  )
  const sessionsForEvents = sessionIdsNeeded.length
    ? await PlayerSession.find({ _id: { $in: sessionIdsNeeded } })
        .select('user_id username partner_code currency')
        .lean()
    : []

  const sessionMap = new Map(
    sessionsForEvents.map((s) => [String(s._id), s])
  )

  let totalRounds = 0
  let wins = 0
  let losses = 0
  let draws = 0
  let unknown = 0
  let totalBet = 0
  let totalPayout = 0
  const playerMap = new Map()

  for (const ev of transferEvents) {
    const data = ev.event_data || {}
    const bet = Number(data.bet || 0)
    const win = Number(data.win || 0)
    const ttype = Number(data.ttype || 1)
    const isRefund = ttype === 2 || data.game_type === 'refund'

    const sess = sessionMap.get(String(ev.session_id))
    const playerId = sess?.user_id || sess?.username || 'unknown'
    const playerUsername = sess?.username || playerId

    if (!playerMap.has(playerId)) {
      playerMap.set(playerId, {
        playerId,
        playerUsername,
        totalRounds: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        totalBet: 0,
        totalPayout: 0,
        netPayout: 0,
      })
    }

    const playerRow = playerMap.get(playerId)

    if (isRefund) {
      totalBet -= bet
      playerRow.totalBet -= bet
      playerRow.netPayout = playerRow.totalPayout - playerRow.totalBet
      continue
    }

    const result = classifyRoundResult(data)
    totalRounds += 1
    totalBet += bet
    totalPayout += win

    playerRow.totalRounds += 1
    playerRow.totalBet += bet
    playerRow.totalPayout += win
    playerRow.netPayout = playerRow.totalPayout - playerRow.totalBet

    if (result === 'WIN') {
      wins += 1
      playerRow.wins += 1
    } else if (result === 'LOSS') {
      losses += 1
      playerRow.losses += 1
    } else if (result === 'DRAW') {
      draws += 1
      playerRow.draws += 1
    } else {
      unknown += 1
    }
  }

  const byPlayer = Array.from(playerMap.values()).sort(
    (a, b) => b.totalBet - a.totalBet || b.totalRounds - a.totalRounds
  )

  return {
    summary: {
      totalSessions,
      activeSessions: statusCounts.active,
      createdSessions: statusCounts.created,
      closedSessions: statusCounts.closed,
      expiredSessions: statusCounts.expired,
      failedSessions: statusCounts.failed,
      uniquePlayers: distinctPlayers.length,
      totalRounds,
      wins,
      losses,
      draws,
      unknown,
      totalBet: Math.round(totalBet * 100) / 100,
      totalPayout: Math.round(totalPayout * 100) / 100,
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
        ...(sessionIds.length ? [{ session_id: { $in: sessionIds } }] : []),
      ]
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

    const mapped = rawEvents
      .map((ev) => {
        const data = ev.event_data || {}
        const sess = sessionMap.get(String(ev.session_id))
        const result = classifyRoundResult(data)
        return {
          _id: ev._id,
          createdAt: ev.created_at,
          playerUsername: sess?.username || '—',
          playerId: sess?.user_id || '—',
          gameCode: data.gid || sess?.metadata?.game_code || sess?.gid || '—',
          operatorId: data.partner_code || sess?.partner_code || '—',
          result,
          betAmount: Number(data.bet || 0),
          payout: Number(data.win || 0),
          currency: sess?.currency || 'INR',
          roundId: data.roundid || data.tranid || '—',
          sessionId: String(ev.session_id),
          payload: data,
        }
      })
      .filter((item) => (!resultFilter ? true : item.result === resultFilter))

    const total = mapped.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const paged = mapped.slice((page - 1) * limit, page * limit)

    res.status(200).json({
      success: true,
      events: paged,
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

    const match = {}
    if (req.query.operatorId) {
      match.partner_code = String(req.query.operatorId).trim().toUpperCase()
    }
    if (req.query.search) {
      const escaped = escapeRegex(String(req.query.search).trim())
      const regex = new RegExp(escaped, 'i')
      match.$or = [{ username: regex }, { user_id: regex }]
    }

    const aggregatedPlayers = await PlayerSession.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            partner_code: '$partner_code',
            playerKey: { $ifNull: ['$user_id', '$username'] },
          },
          user_id: { $first: '$user_id' },
          username: { $first: '$username' },
          partner_code: { $first: '$partner_code' },
          currency: { $first: '$currency' },
          lastGameName: { $first: '$metadata.game_name' },
          lastGameCode: { $first: '$metadata.game_code' },
          lastGid: { $first: '$gid' },
          lastSessionId: { $first: '$_id' },
          lastStatus: { $first: '$status' },
          totalSessions: { $sum: 1 },
          activeSessions: {
            $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
          },
          joinedAt: { $min: '$createdAt' },
          lastActiveAt: { $max: '$createdAt' },
          sessionIds: { $push: '$_id' },
        },
      },
      { $sort: { lastActiveAt: -1 } },
    ])

    const allSessionIds = aggregatedPlayers.flatMap((p) => p.sessionIds)

    const [latestBalances, roundStats] = allSessionIds.length
      ? await Promise.all([
          SessionEvent.aggregate([
            {
              $match: {
                session_id: { $in: allSessionIds },
                event_type: 'callback_received',
                'event_data.status': true,
                'event_data.balance': { $type: 'number' },
              },
            },
            { $sort: { created_at: -1 } },
            {
              $group: {
                _id: '$session_id',
                balance: { $first: '$event_data.balance' },
                createdAt: { $first: '$created_at' },
              },
            },
          ]),
          SessionEvent.aggregate([
            {
              $match: {
                session_id: { $in: allSessionIds },
                event_type: 'callback_received',
                'event_data.opType': 2052,
                'event_data.status': true,
              },
            },
            {
              $group: {
                _id: '$session_id',
                rounds: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$event_data.ttype', 2] },
                          { $eq: ['$event_data.game_type', 'refund'] },
                        ],
                      },
                      0,
                      1,
                    ],
                  },
                },
                totalBet: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$event_data.ttype', 2] },
                          { $eq: ['$event_data.game_type', 'refund'] },
                        ],
                      },
                      { $multiply: [{ $ifNull: ['$event_data.bet', 0] }, -1] },
                      { $ifNull: ['$event_data.bet', 0] },
                    ],
                  },
                },
                totalPayout: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$event_data.ttype', 2] },
                          { $eq: ['$event_data.game_type', 'refund'] },
                        ],
                      },
                      0,
                      { $ifNull: ['$event_data.win', 0] },
                    ],
                  },
                },
              },
            },
          ]),
        ])
      : [[], []]

    const balanceBySession = new Map(
      latestBalances.map((b) => [String(b._id), b])
    )
    const statsBySession = new Map(
      roundStats.map((r) => [String(r._id), r])
    )

    const players = aggregatedPlayers.map((p) => {
      let balance = null
      let balanceTs = 0
      let totalRounds = 0
      let totalBet = 0
      let totalPayout = 0

      for (const sid of p.sessionIds) {
        const key = String(sid)
        const b = balanceBySession.get(key)
        if (b) {
          const ts = new Date(b.createdAt).getTime()
          if (ts >= balanceTs) {
            balanceTs = ts
            balance = b.balance
          }
        }

        const st = statsBySession.get(key)
        if (st) {
          totalRounds += st.rounds || 0
          totalBet += st.totalBet || 0
          totalPayout += st.totalPayout || 0
        }
      }

      const lastGame =
        p.lastGameName && (p.lastGameCode || p.lastGid)
          ? `${p.lastGameName} (${p.lastGameCode || p.lastGid})`
          : p.lastGameName || p.lastGameCode || p.lastGid || '—'

      return {
        id: p.user_id || p.username,
        name: p.username || p.user_id || '—',
        operator: p.partner_code,
        game: lastGame,
        currency: p.currency || 'INR',
        balance: balance ?? 0,
        hasBalance: balance !== null,
        totalSessions: p.totalSessions,
        activeSessions: p.activeSessions,
        totalRounds,
        totalBet: Math.round(totalBet * 100) / 100,
        totalPayout: Math.round(totalPayout * 100) / 100,
        status: p.activeSessions > 0 ? 'active' : p.lastStatus || 'inactive',
        joinedAt: p.joinedAt,
        lastActiveAt: p.lastActiveAt,
        lastSessionId: String(p.lastSessionId),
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
        ...(sessionIds.length ? [{ session_id: { $in: sessionIds } }] : []),
      ]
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

      const roundKey = rawRoundId
        ? `${ev.session_id}:${rawRoundId}`
        : `${ev.session_id}:tran:${data.tranid || ev._id}`

      if (!roundsMap.has(roundKey)) {
        roundsMap.set(roundKey, {
          roundKey,
          roundId: rawRoundId || String(data.tranid || ev._id),
          hasExplicitRoundId: Boolean(rawRoundId),
          sessionId: String(ev.session_id),
          operatorId: data.partner_code || sess?.partner_code || '—',
          gameCode: sess?.metadata?.game_code || sess?.gid || data.gid || '—',
          gameName: sess?.metadata?.game_name || null,
          gid: data.gid || sess?.gid || null,
          playerId: sess?.user_id || '—',
          playerUsername: sess?.username || '—',
          currency: sess?.currency || 'INR',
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

    res.status(200).json({
      success: true,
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

    const eventFilter = {
      event_type: 'callback_received',
      'event_data.opType': 2052,
      'event_data.status': true,
      ...buildDateRangeFilter(req.query.from, req.query.to, 'created_at'),
    }

    if (req.query.operatorId) {
      eventFilter['event_data.partner_code'] = String(req.query.operatorId)
        .trim()
        .toUpperCase()
    }

    const events = await SessionEvent.find(eventFilter)
      .sort({ created_at: 1 })
      .lean()

    const sessionIds = Array.from(
      new Set(events.map((e) => String(e.session_id)))
    )
    const sessions = sessionIds.length
      ? await PlayerSession.find({ _id: { $in: sessionIds } })
          .select('user_id username partner_code gid currency metadata')
          .lean()
      : []

    const sessionMap = new Map(sessions.map((s) => [String(s._id), s]))

    let totalBet = 0
    let totalPayout = 0
    let totalRounds = 0

    const operatorMap = new Map()
    const gameMap = new Map()
    const dailyMap = new Map()

    const now = Date.now()
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
    const currentPeriodStart = now - thirtyDaysMs
    const prevPeriodStart = now - thirtyDaysMs * 2
    let current30dRev = 0
    let prev30dRev = 0

    for (const ev of events) {
      const data = ev.event_data || {}
      const sess = sessionMap.get(String(ev.session_id))
      const bet = Number(data.bet || 0)
      const win = Number(data.win || 0)
      const ttype = Number(data.ttype || 1)
      const gameType = String(data.game_type || 'spin').toLowerCase()
      const isRefund = ttype === 2 || gameType === 'refund'

      const effectiveBet = isRefund ? -bet : bet
      const effectiveWin = isRefund ? 0 : win
      const roundDelta = isRefund ? 0 : 1
      const revDelta = effectiveBet - effectiveWin

      totalBet += effectiveBet
      totalPayout += effectiveWin
      totalRounds += roundDelta

      const ts = new Date(ev.created_at).getTime()
      if (ts >= currentPeriodStart) {
        current30dRev += revDelta
      } else if (ts >= prevPeriodStart) {
        prev30dRev += revDelta
      }

      // 1. Operator aggregation
      const operatorId =
        data.partner_code || sess?.partner_code || 'UNKNOWN'
      if (!operatorMap.has(operatorId)) {
        operatorMap.set(operatorId, {
          operatorId,
          totalBet: 0,
          totalPayout: 0,
          revenue: 0,
          rounds: 0,
          players: new Set(),
        })
      }
      const opEntry = operatorMap.get(operatorId)
      opEntry.totalBet += effectiveBet
      opEntry.totalPayout += effectiveWin
      opEntry.revenue += revDelta
      opEntry.rounds += roundDelta
      if (sess?.user_id || sess?.username) {
        opEntry.players.add(String(sess.user_id || sess.username))
      }

      // 2. Game aggregation
      const gameCode = String(
        sess?.metadata?.game_code || sess?.gid || data.gid || 'UNKNOWN'
      ).toUpperCase()
      const gameName = sess?.metadata?.game_name || gameCode
      if (!gameMap.has(gameCode)) {
        gameMap.set(gameCode, {
          code: gameCode,
          name: gameName,
          bets: 0,
          payouts: 0,
          revenue: 0,
          rounds: 0,
          players: new Set(),
        })
      }
      const gameEntry = gameMap.get(gameCode)
      if (sess?.metadata?.game_name) {
        gameEntry.name = sess.metadata.game_name
      }
      gameEntry.bets += effectiveBet
      gameEntry.payouts += effectiveWin
      gameEntry.revenue += revDelta
      gameEntry.rounds += roundDelta
      if (sess?.user_id || sess?.username) {
        gameEntry.players.add(String(sess.user_id || sess.username))
      }

      // 3. Daily chart aggregation
      const dayKey = new Date(ev.created_at).toISOString().slice(0, 10)
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, {
          isoDate: dayKey,
          date: new Date(dayKey).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
          }),
          bets: 0,
          payouts: 0,
          value: 0,
          rounds: 0,
        })
      }
      const dayEntry = dailyMap.get(dayKey)
      dayEntry.bets += effectiveBet
      dayEntry.payouts += effectiveWin
      dayEntry.value += revDelta
      dayEntry.rounds += roundDelta
    }

    const totalRevenue = Math.round((totalBet - totalPayout) * 100) / 100
    const roundedBet = Math.round(totalBet * 100) / 100
    const roundedPayout = Math.round(totalPayout * 100) / 100

    const monthlyGrowth =
      prev30dRev !== 0
        ? Math.round(((current30dRev - prev30dRev) / Math.abs(prev30dRev)) * 1000) / 10
        : current30dRev > 0
          ? 100
          : 0

    const byOperatorRaw = Array.from(operatorMap.values())
    const totalAbsOpRev =
      byOperatorRaw.reduce((sum, o) => sum + Math.max(0, o.revenue), 0) || 1

    const byOperator = byOperatorRaw
      .map((o) => ({
        operatorId: o.operatorId,
        totalBet: Math.round(o.totalBet * 100) / 100,
        totalPayout: Math.round(o.totalPayout * 100) / 100,
        revenue: Math.round(o.revenue * 100) / 100,
        rtp:
          o.totalBet > 0
            ? Math.round((o.totalPayout / o.totalBet) * 10000) / 100
            : 0,
        rounds: o.rounds,
        players: o.players.size,
        share:
          o.revenue > 0
            ? Math.round((o.revenue / totalAbsOpRev) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.totalBet - a.totalBet)

    const allGames = Array.from(gameMap.values()).sort(
      (a, b) => b.revenue - a.revenue || b.bets - a.bets
    )
    const positiveGameRevSum = allGames
      .slice(0, 5)
      .reduce((sum, g) => sum + Math.max(0, g.revenue), 0)
    const shareDenominator =
      positiveGameRevSum > 0
        ? positiveGameRevSum
        : allGames.slice(0, 5).reduce((sum, g) => sum + Math.max(0, g.bets), 0) ||
          1

    const totalAbsGameRev =
      allGames.reduce((sum, g) => sum + Math.max(0, g.revenue), 0) || 1

    const byGame = allGames.map((g) => {
      const bets = Math.round(g.bets * 100) / 100
      const payouts = Math.round(g.payouts * 100) / 100
      const revenue = Math.round(g.revenue * 100) / 100
      return {
        name: g.name,
        code: g.code,
        bets,
        payouts,
        revenue,
        rounds: g.rounds,
        players: g.players.size,
        rtp: bets > 0 ? Math.round((payouts / bets) * 10000) / 100 : 0,
        share:
          revenue > 0
            ? Math.round((revenue / totalAbsGameRev) * 1000) / 10
            : 0,
      }
    })

    const topGames = allGames.slice(0, 5).map((g) => {
      const basis = positiveGameRevSum > 0 ? Math.max(0, g.revenue) : Math.max(0, g.bets)
      return {
        name: g.name,
        code: g.code,
        bets: Math.round(g.bets * 100) / 100,
        payouts: Math.round(g.payouts * 100) / 100,
        revenue: Math.round(g.revenue * 100) / 100,
        rounds: g.rounds,
        percentage: Math.round((basis / shareDenominator) * 100),
      }
    })

    const revenueChart = Array.from(dailyMap.values())
      .sort((a, b) => a.isoDate.localeCompare(b.isoDate))
      .map((d) => ({
        date: d.date,
        isoDate: d.isoDate,
        value: Math.round(d.value * 100) / 100,
        bets: Math.round(d.bets * 100) / 100,
        payouts: Math.round(d.payouts * 100) / 100,
        rounds: d.rounds,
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
