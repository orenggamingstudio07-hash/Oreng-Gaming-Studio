import DailyPlayerStats from '../model/dailyPlayerStats.js'
import DailyStats from '../model/dailyStats.js'
import PlayerSession from '../model/playerSession.js'
import PlayerStats from '../model/playerStats.js'
import SessionEvent from '../model/sessionEvent.js'
import {
  UNASSIGNED_GAME_CODE,
  classifyRoundResult,
  getReportingDayKey,
  getReportingDayWindow,
  getRetentionWindow,
  getStatsTzOffsetMinutes,
  isValidSessionStatus,
  normalizeGameCode,
  normalizeGid,
  normalizePartnerCode,
  resolvePlayerIdentity,
  shiftDayKey,
} from '../utils/statsDate.js'

const DEFAULT_SYNC_INTERVAL_MS = 15 * 60 * 1000 // 15 minutes

let initialSyncPromise = null
let maintenanceRunning = false
let maintenanceTimer = null

const nonEmptyExpr = (expr) => ({
  $cond: [
    {
      $and: [
        { $ne: [expr, null] },
        { $ne: [expr, ''] },
      ],
    },
    { $toString: expr },
    null,
  ],
})

const safeCall = async (label, fn) => {
  try {
    return await fn()
  } catch (error) {
    console.error(`[StatsSync] ${label} failed:`, error.message)
    return null
  }
}

export const recordSessionCreated = async (session) =>
  safeCall('recordSessionCreated', async () => {
    if (!session) return

    const createdAt = session.createdAt ? new Date(session.createdAt) : new Date()
    const dayKey = getReportingDayKey(createdAt)
    const dayWindow = getReportingDayWindow(dayKey)
    if (!dayKey || !dayWindow) return

    const partnerCode = normalizePartnerCode(session.partner_code)
    const gameCode = normalizeGameCode(
      session.metadata?.game_code || session.gid
    )
    const gid = normalizeGid(session.gid)
    const { userId, username, playerKey } = resolvePlayerIdentity(session)
    const currency = String(session.currency || 'INR').trim().toUpperCase() || 'INR'
    const status = isValidSessionStatus(session.status)
      ? session.status.toLowerCase()
      : 'created'
    const statusField = `${status}_sessions`

    await Promise.all([
      DailyStats.updateOne(
        { date: dayKey, partner_code: partnerCode, game_code: gameCode },
        {
          $inc: { total_sessions: 1, [statusField]: 1 },
          $set: {
            operator_id: session.operator_id || null,
            date_start: dayWindow.dateStart,
            date_end: dayWindow.dateEnd,
            last_synced_at: new Date(),
            ...(gid ? { gid } : {}),
            ...(session.metadata?.game_name
              ? { game_name: session.metadata.game_name }
              : {}),
          },
        },
        { upsert: true }
      ),
      DailyPlayerStats.updateOne(
        {
          date: dayKey,
          partner_code: partnerCode,
          player_key: playerKey,
          game_code: gameCode,
        },
        {
          $inc: { total_sessions: 1, [statusField]: 1 },
          $set: {
            user_id: userId,
            username,
            currency,
            last_active_at: createdAt,
            ...(gid ? { gid } : {}),
          },
          $setOnInsert: {
            first_active_at: createdAt,
          },
        },
        { upsert: true }
      ),
      PlayerStats.updateOne(
        { partner_code: partnerCode, player_key: playerKey },
        {
          $inc: {
            total_sessions: 1,
            ...(status === 'active' ? { active_sessions: 1 } : {}),
          },
          $set: {
            user_id: userId,
            username,
            currency,
            last_session_id: session._id,
            last_status: status,
            last_active_at: createdAt,
            ...(gameCode !== UNASSIGNED_GAME_CODE
              ? { last_game_code: gameCode }
              : {}),
            ...(gid ? { last_gid: gid } : {}),
            ...(session.metadata?.game_name
              ? { last_game_name: session.metadata.game_name }
              : {}),
          },
          $setOnInsert: {
            joined_at: createdAt,
          },
        },
        { upsert: true }
      ),
    ])
  })

export const recordSessionLaunched = async ({
  session,
  prevStatus = 'created',
  prevGameCode = null,
  prevGid = null,
}) =>
  safeCall('recordSessionLaunched', async () => {
    if (!session) return

    const createdAt = session.createdAt ? new Date(session.createdAt) : new Date()
    const launchedAt = new Date()
    const dayKey = getReportingDayKey(createdAt)
    const dayWindow = getReportingDayWindow(dayKey)
    if (!dayKey || !dayWindow) return

    const partnerCode = normalizePartnerCode(session.partner_code)
    const oldGameCode = normalizeGameCode(prevGameCode || prevGid)
    const newGameCode = normalizeGameCode(
      session.metadata?.game_code || session.gid
    )
    const gid = normalizeGid(session.gid)
    const { userId, username, playerKey } = resolvePlayerIdentity(session)
    const currency = String(session.currency || 'INR').trim().toUpperCase() || 'INR'
    const normalizedPrevStatus = isValidSessionStatus(prevStatus)
      ? prevStatus.toLowerCase()
      : 'created'
    const prevStatusField = `${normalizedPrevStatus}_sessions`

    if (oldGameCode !== newGameCode) {
      await Promise.all([
        DailyStats.updateOne(
          {
            date: dayKey,
            partner_code: partnerCode,
            game_code: oldGameCode,
            total_sessions: { $gt: 0 },
            [prevStatusField]: { $gt: 0 },
          },
          {
            $inc: { total_sessions: -1, [prevStatusField]: -1 },
            $set: { last_synced_at: launchedAt },
          }
        ),
        DailyStats.updateOne(
          { date: dayKey, partner_code: partnerCode, game_code: newGameCode },
          {
            $inc: { total_sessions: 1, active_sessions: 1 },
            $set: {
              operator_id: session.operator_id || null,
              date_start: dayWindow.dateStart,
              date_end: dayWindow.dateEnd,
              last_synced_at: launchedAt,
              ...(gid ? { gid } : {}),
              ...(session.metadata?.game_name
                ? { game_name: session.metadata.game_name }
                : {}),
            },
          },
          { upsert: true }
        ),
        DailyPlayerStats.updateOne(
          {
            date: dayKey,
            partner_code: partnerCode,
            player_key: playerKey,
            game_code: oldGameCode,
            total_sessions: { $gt: 0 },
            [prevStatusField]: { $gt: 0 },
          },
          {
            $inc: { total_sessions: -1, [prevStatusField]: -1 },
          }
        ),
        DailyPlayerStats.updateOne(
          {
            date: dayKey,
            partner_code: partnerCode,
            player_key: playerKey,
            game_code: newGameCode,
          },
          {
            $inc: { total_sessions: 1, active_sessions: 1 },
            $set: {
              user_id: userId,
              username,
              currency,
              last_active_at: launchedAt,
              ...(gid ? { gid } : {}),
            },
            $setOnInsert: {
              first_active_at: createdAt,
            },
          },
          { upsert: true }
        ),
      ])
    } else if (normalizedPrevStatus !== 'active') {
      await Promise.all([
        DailyStats.updateOne(
          {
            date: dayKey,
            partner_code: partnerCode,
            game_code: newGameCode,
            [prevStatusField]: { $gt: 0 },
          },
          {
            $inc: { [prevStatusField]: -1, active_sessions: 1 },
            $set: {
              last_synced_at: launchedAt,
              ...(gid ? { gid } : {}),
              ...(session.metadata?.game_name
                ? { game_name: session.metadata.game_name }
                : {}),
            },
          }
        ),
        DailyPlayerStats.updateOne(
          {
            date: dayKey,
            partner_code: partnerCode,
            player_key: playerKey,
            game_code: newGameCode,
            [prevStatusField]: { $gt: 0 },
          },
          {
            $inc: { [prevStatusField]: -1, active_sessions: 1 },
            $set: { last_active_at: launchedAt },
          }
        ),
      ])
    }

    await PlayerStats.updateOne(
      { partner_code: partnerCode, player_key: playerKey },
      {
        ...(normalizedPrevStatus !== 'active'
          ? { $inc: { active_sessions: 1 } }
          : {}),
        $set: {
          user_id: userId,
          username,
          currency,
          last_game_code:
            newGameCode !== UNASSIGNED_GAME_CODE ? newGameCode : null,
          last_game_name: session.metadata?.game_name || null,
          last_gid: gid,
          last_session_id: session._id,
          last_status: 'active',
          last_active_at: launchedAt,
        },
        $setOnInsert: {
          joined_at: createdAt,
          total_sessions: 1,
        },
      },
      { upsert: true }
    )
  })

export const recordSessionExpired = async ({ session, prevStatus }) =>
  safeCall('recordSessionExpired', async () => {
    if (!session) return
    const normalizedPrev = isValidSessionStatus(prevStatus)
      ? prevStatus.toLowerCase()
      : 'created'
    if (normalizedPrev === 'expired') return

    const createdAt = session.createdAt ? new Date(session.createdAt) : new Date()
    const dayKey = getReportingDayKey(createdAt)
    if (!dayKey) return

    const partnerCode = normalizePartnerCode(session.partner_code)
    const gameCode = normalizeGameCode(
      session.metadata?.game_code || session.gid
    )
    const { playerKey } = resolvePlayerIdentity(session)
    const prevField = `${normalizedPrev}_sessions`

    await Promise.all([
      DailyStats.updateOne(
        {
          date: dayKey,
          partner_code: partnerCode,
          game_code: gameCode,
          [prevField]: { $gt: 0 },
        },
        {
          $inc: { [prevField]: -1, expired_sessions: 1 },
          $set: { last_synced_at: new Date() },
        }
      ),
      DailyPlayerStats.updateOne(
        {
          date: dayKey,
          partner_code: partnerCode,
          player_key: playerKey,
          game_code: gameCode,
          [prevField]: { $gt: 0 },
        },
        {
          $inc: { [prevField]: -1, expired_sessions: 1 },
        }
      ),
      PlayerStats.updateOne(
        {
          partner_code: partnerCode,
          player_key: playerKey,
          ...(normalizedPrev === 'active' ? { active_sessions: { $gt: 0 } } : {}),
        },
        {
          ...(normalizedPrev === 'active'
            ? { $inc: { active_sessions: -1 } }
            : {}),
          $set: { last_status: 'expired' },
        }
      ),
    ])
  })

export const recordBalanceCallback = async ({
  session,
  balance,
  createdAt = new Date(),
}) =>
  safeCall('recordBalanceCallback', async () => {
    if (!session || typeof balance !== 'number' || !Number.isFinite(balance)) {
      return
    }
    const partnerCode = normalizePartnerCode(session.partner_code)
    const { userId, username, playerKey } = resolvePlayerIdentity(session)
    const currency = String(session.currency || 'INR').trim().toUpperCase() || 'INR'
    const ts = createdAt instanceof Date ? createdAt : new Date(createdAt)

    await PlayerStats.updateOne(
      { partner_code: partnerCode, player_key: playerKey },
      {
        $set: {
          user_id: userId,
          username,
          currency,
          last_balance: balance,
          has_balance: true,
          last_balance_at: ts,
          last_active_at: ts,
        },
        $setOnInsert: {
          joined_at: session.createdAt || ts,
          last_session_id: session._id,
          last_status: session.status || 'active',
        },
      },
      { upsert: true }
    )
  })

export const recordCreditTransfer = async ({
  session,
  gid,
  bet,
  win,
  game_type,
  ttype,
  balance = null,
  createdAt = new Date(),
}) =>
  safeCall('recordCreditTransfer', async () => {
    if (!session) return

    const ts = createdAt instanceof Date ? createdAt : new Date(createdAt)
    const dayKey = getReportingDayKey(ts)
    const dayWindow = getReportingDayWindow(dayKey)
    if (!dayKey || !dayWindow) return

    const partnerCode = normalizePartnerCode(session.partner_code)
    const gameCode = normalizeGameCode(
      session.metadata?.game_code || session.gid || gid
    )
    const normalizedGid = normalizeGid(gid || session.gid)
    const { userId, username, playerKey } = resolvePlayerIdentity(session)
    const currency = String(session.currency || 'INR').trim().toUpperCase() || 'INR'

    const betNum = Number(bet || 0)
    const winNum = Number(win || 0)
    const ttypeNum = Number(ttype || 1)
    const gameTypeStr = String(game_type || 'spin').toLowerCase()
    const isRefund = ttypeNum === 2 || gameTypeStr === 'refund'

    let incFields
    if (isRefund) {
      incFields = {
        refund_count: 1,
        refund_amount: betNum,
        total_bet: -betNum,
        ggr: -betNum,
      }
    } else {
      const result = classifyRoundResult({
        bet: betNum,
        win: winNum,
        ttype: ttypeNum,
        game_type: gameTypeStr,
      })
      incFields = {
        total_rounds: 1,
        wins: result === 'WIN' ? 1 : 0,
        losses: result === 'LOSS' ? 1 : 0,
        draws: result === 'DRAW' ? 1 : 0,
        unknown: result === 'UNKNOWN' ? 1 : 0,
        gross_bet: betNum,
        total_bet: betNum,
        total_payout: winNum,
        ggr: betNum - winNum,
      }
    }

    const playerRoundInc = {
      total_rounds: incFields.total_rounds || 0,
      total_bet: incFields.total_bet || 0,
      total_payout: incFields.total_payout || 0,
    }

    await Promise.all([
      DailyStats.updateOne(
        { date: dayKey, partner_code: partnerCode, game_code: gameCode },
        {
          $inc: incFields,
          $set: {
            operator_id: session.operator_id || null,
            date_start: dayWindow.dateStart,
            date_end: dayWindow.dateEnd,
            last_synced_at: ts,
            ...(normalizedGid ? { gid: normalizedGid } : {}),
            ...(session.metadata?.game_name
              ? { game_name: session.metadata.game_name }
              : {}),
          },
        },
        { upsert: true }
      ),
      DailyPlayerStats.updateOne(
        {
          date: dayKey,
          partner_code: partnerCode,
          player_key: playerKey,
          game_code: gameCode,
        },
        {
          $inc: incFields,
          $set: {
            user_id: userId,
            username,
            currency,
            last_active_at: ts,
            ...(normalizedGid ? { gid: normalizedGid } : {}),
          },
          $setOnInsert: {
            first_active_at: ts,
          },
        },
        { upsert: true }
      ),
      PlayerStats.updateOne(
        { partner_code: partnerCode, player_key: playerKey },
        {
          $inc: playerRoundInc,
          $set: {
            user_id: userId,
            username,
            currency,
            last_active_at: ts,
            ...(gameCode !== UNASSIGNED_GAME_CODE
              ? { last_game_code: gameCode }
              : {}),
            ...(normalizedGid ? { last_gid: normalizedGid } : {}),
            ...(session.metadata?.game_name
              ? { last_game_name: session.metadata.game_name }
              : {}),
            ...(typeof balance === 'number' && Number.isFinite(balance)
              ? {
                  last_balance: balance,
                  has_balance: true,
                  last_balance_at: ts,
                }
              : {}),
          },
          $setOnInsert: {
            joined_at: session.createdAt || ts,
            last_session_id: session._id,
            last_status: session.status || 'active',
          },
        },
        { upsert: true }
      ),
    ])
  })

const discoverRawDayKeys = async (filter = {}) => {
  const tzOffsetMs = -getStatsTzOffsetMinutes() * 60 * 1000

  const [sessionDays, eventDays] = await Promise.all([
    PlayerSession.aggregate([
      ...(filter.sessionMatch ? [{ $match: filter.sessionMatch }] : []),
      {
        $project: {
          day: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: { $add: ['$createdAt', tzOffsetMs] },
            },
          },
        },
      },
      { $group: { _id: '$day' } },
    ]),
    SessionEvent.aggregate([
      ...(filter.eventMatch ? [{ $match: filter.eventMatch }] : []),
      {
        $project: {
          day: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: { $add: ['$created_at', tzOffsetMs] },
            },
          },
        },
      },
      { $group: { _id: '$day' } },
    ]),
  ])

  const set = new Set()
  for (const row of sessionDays) {
    if (row._id) set.add(row._id)
  }
  for (const row of eventDays) {
    if (row._id) set.add(row._id)
  }
  return Array.from(set).sort()
}

const syncPlayerStatsBatch = async (playerIdentities) => {
  if (!playerIdentities.length) return

  const orFilters = playerIdentities.map((item) => ({
    partner_code: item.partner_code,
    player_key: item.player_key,
  }))
  const partnerCodes = Array.from(
    new Set(playerIdentities.map((i) => i.partner_code))
  )
  const playerKeys = Array.from(
    new Set(playerIdentities.map((i) => i.player_key))
  )

  const [lifetimeRows, existingProfiles, rawSessions, rawBalanceEvents] =
    await Promise.all([
      DailyPlayerStats.aggregate([
        { $match: { $or: orFilters } },
        { $sort: { last_active_at: 1 } },
        {
          $group: {
            _id: {
              partner_code: '$partner_code',
              player_key: '$player_key',
            },
            user_id: { $max: '$user_id' },
            username: { $last: '$username' },
            currency: { $last: '$currency' },
            total_sessions: { $sum: '$total_sessions' },
            active_sessions: { $sum: '$active_sessions' },
            total_rounds: { $sum: '$total_rounds' },
            total_bet: { $sum: '$total_bet' },
            total_payout: { $sum: '$total_payout' },
            joined_at: { $min: '$first_active_at' },
            last_active_at: { $max: '$last_active_at' },
          },
        },
      ]),
      PlayerStats.find({ $or: orFilters }).lean(),
      PlayerSession.aggregate([
        {
          $match: {
            partner_code: { $in: partnerCodes },
            $or: [
              { user_id: { $in: playerKeys } },
              { username: { $in: playerKeys } },
            ],
          },
        },
        { $sort: { createdAt: -1 } },
        {
          $project: {
            partner_code: { $toUpper: { $ifNull: ['$partner_code', 'UNKNOWN'] } },
            player_key: {
              $ifNull: [
                nonEmptyExpr('$user_id'),
                { $ifNull: [nonEmptyExpr('$username'), 'unknown'] },
              ],
            },
            user_id: 1,
            username: 1,
            currency: 1,
            gid: 1,
            status: 1,
            metadata: 1,
            createdAt: 1,
          },
        },
        {
          $group: {
            _id: {
              partner_code: '$partner_code',
              player_key: '$player_key',
            },
            last_session_id: { $first: '$_id' },
            last_status: { $first: '$status' },
            last_game_name: { $first: '$metadata.game_name' },
            last_game_code: { $first: '$metadata.game_code' },
            last_gid: { $first: '$gid' },
            currency: { $first: '$currency' },
            createdAt: { $first: '$createdAt' },
          },
        },
      ]),
      SessionEvent.aggregate([
        {
          $match: {
            event_type: 'callback_received',
            'event_data.status': true,
            'event_data.balance': { $type: 'number' },
            'event_data.partner_code': { $in: partnerCodes },
          },
        },
        { $sort: { created_at: -1 } },
        {
          $lookup: {
            from: PlayerSession.collection.name,
            localField: 'session_id',
            foreignField: '_id',
            pipeline: [{ $project: { user_id: 1, username: 1, partner_code: 1 } }],
            as: '_sess',
          },
        },
        { $unwind: { path: '$_sess', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            partner_code: {
              $toUpper: {
                $ifNull: [
                  nonEmptyExpr('$event_data.partner_code'),
                  { $ifNull: [nonEmptyExpr('$_sess.partner_code'), 'UNKNOWN'] },
                ],
              },
            },
            player_key: {
              $ifNull: [
                nonEmptyExpr('$event_data.user_id'),
                {
                  $ifNull: [
                    nonEmptyExpr('$_sess.user_id'),
                    {
                      $ifNull: [
                        nonEmptyExpr('$event_data.username'),
                        { $ifNull: [nonEmptyExpr('$_sess.username'), 'unknown'] },
                      ],
                    },
                  ],
                },
              ],
            },
            balance: '$event_data.balance',
            created_at: '$created_at',
          },
        },
        {
          $match: {
            player_key: { $in: playerKeys },
          },
        },
        {
          $group: {
            _id: {
              partner_code: '$partner_code',
              player_key: '$player_key',
            },
            balance: { $first: '$balance' },
            created_at: { $first: '$created_at' },
          },
        },
      ]),
    ])

  const existingMap = new Map(
    existingProfiles.map((p) => [`${p.partner_code}::${p.player_key}`, p])
  )
  const latestSessMap = new Map(
    rawSessions.map((s) => [`${s._id.partner_code}::${s._id.player_key}`, s])
  )
  const latestBalMap = new Map(
    rawBalanceEvents.map((b) => [`${b._id.partner_code}::${b._id.player_key}`, b])
  )

  const ops = []
  for (const row of lifetimeRows) {
    const key = `${row._id.partner_code}::${row._id.player_key}`
    const existing = existingMap.get(key)
    const latestSess = latestSessMap.get(key)
    const latestBal = latestBalMap.get(key)

    const setDoc = {
      user_id: row.user_id || existing?.user_id || null,
      username: row.username || existing?.username || row._id.player_key,
      currency: row.currency || existing?.currency || 'INR',
      total_sessions: row.total_sessions || 0,
      active_sessions: row.active_sessions || 0,
      total_rounds: row.total_rounds || 0,
      total_bet: row.total_bet || 0,
      total_payout: row.total_payout || 0,
      joined_at: row.joined_at || existing?.joined_at || new Date(),
      last_active_at: row.last_active_at || existing?.last_active_at || new Date(),
    }

    if (
      latestSess &&
      (!existing?.last_active_at ||
        new Date(latestSess.createdAt) >= new Date(existing.last_active_at) ||
        !existing?.last_session_id)
    ) {
      setDoc.last_session_id = latestSess.last_session_id
      setDoc.last_status = latestSess.last_status || 'created'
      setDoc.last_game_name = latestSess.last_game_name || null
      setDoc.last_game_code = normalizeGameCode(
        latestSess.last_game_code || latestSess.last_gid
      )
      if (setDoc.last_game_code === UNASSIGNED_GAME_CODE) {
        setDoc.last_game_code = existing?.last_game_code || null
      }
      setDoc.last_gid = normalizeGid(latestSess.last_gid) || existing?.last_gid || null
    }

    if (
      latestBal &&
      (!existing?.last_balance_at ||
        new Date(latestBal.created_at) >= new Date(existing.last_balance_at))
    ) {
      setDoc.last_balance = latestBal.balance
      setDoc.has_balance = true
      setDoc.last_balance_at = latestBal.created_at
    }

    ops.push({
      updateOne: {
        filter: {
          partner_code: row._id.partner_code,
          player_key: row._id.player_key,
        },
        update: { $set: setDoc },
        upsert: true,
      },
    })
  }

  if (ops.length) {
    await PlayerStats.bulkWrite(ops, { ordered: false })
  }
}

const syncPlayerStatsFromDaily = async (playerIdentities) => {
  const BATCH_SIZE = 200
  for (let i = 0; i < playerIdentities.length; i += BATCH_SIZE) {
    await syncPlayerStatsBatch(playerIdentities.slice(i, i + BATCH_SIZE))
  }
}

export const reconcileDay = async (dayKey, { finalized = false } = {}) => {
  const window = getReportingDayWindow(dayKey)
  if (!window) return { dayKey, skipped: true }

  const { dateStart, dateEnd } = window

  const [hasSessions, hasEvents, hasFinalized] = await Promise.all([
    PlayerSession.exists({ createdAt: { $gte: dateStart, $lte: dateEnd } }),
    SessionEvent.exists({ created_at: { $gte: dateStart, $lte: dateEnd } }),
    DailyStats.exists({ date: dayKey, is_finalized: true }),
  ])

  // Never overwrite already-finalized daily stats once their raw docs have been pruned.
  if (!hasSessions && !hasEvents && hasFinalized) {
    return { dayKey, skipped: true }
  }

  const sessionGameCodeExpr = {
    $toUpper: {
      $ifNull: [
        nonEmptyExpr('$metadata.game_code'),
        { $ifNull: [nonEmptyExpr('$gid'), UNASSIGNED_GAME_CODE] },
      ],
    },
  }

  const eventGameCodeExpr = {
    $toUpper: {
      $ifNull: [
        nonEmptyExpr('$event_data.game_code'),
        {
          $ifNull: [
            nonEmptyExpr('$_sess.metadata.game_code'),
            {
              $ifNull: [
                nonEmptyExpr('$_sess.gid'),
                {
                  $ifNull: [
                    nonEmptyExpr('$event_data.gid'),
                    UNASSIGNED_GAME_CODE,
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  }

  const [
    sessionGameAgg,
    sessionPlayerAgg,
    eventFacetAgg,
    existingDailyDocs,
    existingDailyPlayerDocs,
  ] = await Promise.all([
    PlayerSession.aggregate([
      { $match: { createdAt: { $gte: dateStart, $lte: dateEnd } } },
      {
        $project: {
          operator_id: 1,
          partner_code: { $toUpper: { $ifNull: ['$partner_code', 'UNKNOWN'] } },
          game_code: sessionGameCodeExpr,
          gid: { $toUpper: { $ifNull: [nonEmptyExpr('$gid'), ''] } },
          game_name: '$metadata.game_name',
          status: { $toLower: { $ifNull: ['$status', 'created'] } },
        },
      },
      {
        $group: {
          _id: { partner_code: '$partner_code', game_code: '$game_code' },
          operator_id: { $first: '$operator_id' },
          gid: { $max: '$gid' },
          game_name: { $max: '$game_name' },
          total_sessions: { $sum: 1 },
          created_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'created'] }, 1, 0] },
          },
          active_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
          },
          closed_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] },
          },
          expired_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'expired'] }, 1, 0] },
          },
          failed_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] },
          },
        },
      },
    ]),
    PlayerSession.aggregate([
      { $match: { createdAt: { $gte: dateStart, $lte: dateEnd } } },
      {
        $project: {
          partner_code: { $toUpper: { $ifNull: ['$partner_code', 'UNKNOWN'] } },
          player_key: {
            $ifNull: [
              nonEmptyExpr('$user_id'),
              { $ifNull: [nonEmptyExpr('$username'), 'unknown'] },
            ],
          },
          user_id: nonEmptyExpr('$user_id'),
          username: nonEmptyExpr('$username'),
          currency: { $toUpper: { $ifNull: [nonEmptyExpr('$currency'), 'INR'] } },
          game_code: sessionGameCodeExpr,
          gid: { $toUpper: { $ifNull: [nonEmptyExpr('$gid'), ''] } },
          status: { $toLower: { $ifNull: ['$status', 'created'] } },
          createdAt: 1,
        },
      },
      {
        $group: {
          _id: {
            partner_code: '$partner_code',
            player_key: '$player_key',
            game_code: '$game_code',
          },
          gid: { $max: '$gid' },
          user_id: { $max: '$user_id' },
          username: { $last: '$username' },
          currency: { $last: '$currency' },
          total_sessions: { $sum: 1 },
          created_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'created'] }, 1, 0] },
          },
          active_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
          },
          closed_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] },
          },
          expired_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'expired'] }, 1, 0] },
          },
          failed_sessions: {
            $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] },
          },
          first_active_at: { $min: '$createdAt' },
          last_active_at: { $max: '$createdAt' },
        },
      },
    ]),
    SessionEvent.aggregate([
      {
        $match: {
          created_at: { $gte: dateStart, $lte: dateEnd },
          event_type: 'callback_received',
          'event_data.opType': 2052,
          'event_data.status': true,
        },
      },
      {
        $lookup: {
          from: PlayerSession.collection.name,
          localField: 'session_id',
          foreignField: '_id',
          pipeline: [
            {
              $project: {
                user_id: 1,
                username: 1,
                partner_code: 1,
                gid: 1,
                currency: 1,
                metadata: 1,
              },
            },
          ],
          as: '_sess',
        },
      },
      { $unwind: { path: '$_sess', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          operator_id: 1,
          partner_code: {
            $toUpper: {
              $ifNull: [
                nonEmptyExpr('$event_data.partner_code'),
                { $ifNull: [nonEmptyExpr('$_sess.partner_code'), 'UNKNOWN'] },
              ],
            },
          },
          game_code: eventGameCodeExpr,
          gid: {
            $toUpper: {
              $ifNull: [
                nonEmptyExpr('$event_data.gid'),
                { $ifNull: [nonEmptyExpr('$_sess.gid'), ''] },
              ],
            },
          },
          game_name: {
            $ifNull: [
              nonEmptyExpr('$event_data.game_name'),
              nonEmptyExpr('$_sess.metadata.game_name'),
            ],
          },
          user_id: {
            $ifNull: [
              nonEmptyExpr('$event_data.user_id'),
              nonEmptyExpr('$_sess.user_id'),
            ],
          },
          username: {
            $ifNull: [
              nonEmptyExpr('$event_data.username'),
              nonEmptyExpr('$_sess.username'),
            ],
          },
          currency: {
            $toUpper: {
              $ifNull: [
                nonEmptyExpr('$event_data.currency'),
                { $ifNull: [nonEmptyExpr('$_sess.currency'), 'INR'] },
              ],
            },
          },
          bet: { $toDouble: { $ifNull: ['$event_data.bet', 0] } },
          win: { $toDouble: { $ifNull: ['$event_data.win', 0] } },
          ttype: { $toInt: { $ifNull: ['$event_data.ttype', 1] } },
          game_type: {
            $toLower: { $ifNull: ['$event_data.game_type', 'spin'] },
          },
          created_at: 1,
        },
      },
      {
        $addFields: {
          player_key: {
            $ifNull: [
              '$user_id',
              { $ifNull: ['$username', 'unknown'] },
            ],
          },
          is_refund: {
            $or: [
              { $eq: ['$ttype', 2] },
              { $eq: ['$game_type', 'refund'] },
            ],
          },
        },
      },
      {
        $addFields: {
          is_win: {
            $and: [{ $not: '$is_refund' }, { $gt: ['$win', '$bet'] }],
          },
          is_loss: {
            $and: [
              { $not: '$is_refund' },
              { $gt: ['$bet', 0] },
              { $lt: ['$win', '$bet'] },
            ],
          },
          is_draw: {
            $and: [
              { $not: '$is_refund' },
              { $gt: ['$bet', 0] },
              { $eq: ['$win', '$bet'] },
            ],
          },
        },
      },
      {
        $addFields: {
          is_unknown: {
            $and: [
              { $not: '$is_refund' },
              { $not: '$is_win' },
              { $not: '$is_loss' },
              { $not: '$is_draw' },
            ],
          },
        },
      },
      {
        $facet: {
          byGame: [
            {
              $group: {
                _id: {
                  partner_code: '$partner_code',
                  game_code: '$game_code',
                },
                operator_id: { $first: '$operator_id' },
                gid: { $max: '$gid' },
                game_name: { $max: '$game_name' },
                total_rounds: { $sum: { $cond: ['$is_refund', 0, 1] } },
                wins: { $sum: { $cond: ['$is_win', 1, 0] } },
                losses: { $sum: { $cond: ['$is_loss', 1, 0] } },
                draws: { $sum: { $cond: ['$is_draw', 1, 0] } },
                unknown: { $sum: { $cond: ['$is_unknown', 1, 0] } },
                refund_count: { $sum: { $cond: ['$is_refund', 1, 0] } },
                gross_bet: { $sum: { $cond: ['$is_refund', 0, '$bet'] } },
                refund_amount: { $sum: { $cond: ['$is_refund', '$bet', 0] } },
                total_bet: {
                  $sum: {
                    $cond: [
                      '$is_refund',
                      { $multiply: ['$bet', -1] },
                      '$bet',
                    ],
                  },
                },
                total_payout: { $sum: { $cond: ['$is_refund', 0, '$win'] } },
              },
            },
          ],
          byPlayerGame: [
            {
              $group: {
                _id: {
                  partner_code: '$partner_code',
                  player_key: '$player_key',
                  game_code: '$game_code',
                },
                gid: { $max: '$gid' },
                user_id: { $max: '$user_id' },
                username: { $last: '$username' },
                currency: { $last: '$currency' },
                total_rounds: { $sum: { $cond: ['$is_refund', 0, 1] } },
                wins: { $sum: { $cond: ['$is_win', 1, 0] } },
                losses: { $sum: { $cond: ['$is_loss', 1, 0] } },
                draws: { $sum: { $cond: ['$is_draw', 1, 0] } },
                unknown: { $sum: { $cond: ['$is_unknown', 1, 0] } },
                refund_count: { $sum: { $cond: ['$is_refund', 1, 0] } },
                gross_bet: { $sum: { $cond: ['$is_refund', 0, '$bet'] } },
                refund_amount: { $sum: { $cond: ['$is_refund', '$bet', 0] } },
                total_bet: {
                  $sum: {
                    $cond: [
                      '$is_refund',
                      { $multiply: ['$bet', -1] },
                      '$bet',
                    ],
                  },
                },
                total_payout: { $sum: { $cond: ['$is_refund', 0, '$win'] } },
                first_active_at: { $min: '$created_at' },
                last_active_at: { $max: '$created_at' },
              },
            },
          ],
        },
      },
    ]),
    DailyStats.find({ date: dayKey })
      .select('partner_code game_code')
      .lean(),
    DailyPlayerStats.find({ date: dayKey })
      .select('partner_code player_key game_code')
      .lean(),
  ])

  const eventByGame = eventFacetAgg?.[0]?.byGame || []
  const eventByPlayerGame = eventFacetAgg?.[0]?.byPlayerGame || []

  // Merge DailyStats
  const dailyMap = new Map()
  const ensureDailyEntry = (partnerCode, gameCode) => {
    const key = `${partnerCode}::${gameCode}`
    if (!dailyMap.has(key)) {
      dailyMap.set(key, {
        date: dayKey,
        date_start: dateStart,
        date_end: dateEnd,
        partner_code: partnerCode,
        operator_id: null,
        game_code: gameCode,
        gid: null,
        game_name: null,
        total_sessions: 0,
        created_sessions: 0,
        active_sessions: 0,
        closed_sessions: 0,
        expired_sessions: 0,
        failed_sessions: 0,
        total_rounds: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        unknown: 0,
        refund_count: 0,
        gross_bet: 0,
        refund_amount: 0,
        total_bet: 0,
        total_payout: 0,
        ggr: 0,
        is_finalized: Boolean(finalized),
        last_synced_at: new Date(),
      })
    }
    return dailyMap.get(key)
  }

  for (const row of sessionGameAgg) {
    const entry = ensureDailyEntry(row._id.partner_code, row._id.game_code)
    entry.operator_id = row.operator_id || entry.operator_id
    if (row.gid) entry.gid = row.gid
    if (row.game_name) entry.game_name = row.game_name
    entry.total_sessions = row.total_sessions || 0
    entry.created_sessions = row.created_sessions || 0
    entry.active_sessions = row.active_sessions || 0
    entry.closed_sessions = row.closed_sessions || 0
    entry.expired_sessions = row.expired_sessions || 0
    entry.failed_sessions = row.failed_sessions || 0
  }

  for (const row of eventByGame) {
    const entry = ensureDailyEntry(row._id.partner_code, row._id.game_code)
    entry.operator_id = entry.operator_id || row.operator_id || null
    if (row.gid) entry.gid = row.gid
    if (row.game_name) entry.game_name = row.game_name
    entry.total_rounds = row.total_rounds || 0
    entry.wins = row.wins || 0
    entry.losses = row.losses || 0
    entry.draws = row.draws || 0
    entry.unknown = row.unknown || 0
    entry.refund_count = row.refund_count || 0
    entry.gross_bet = row.gross_bet || 0
    entry.refund_amount = row.refund_amount || 0
    entry.total_bet = row.total_bet || 0
    entry.total_payout = row.total_payout || 0
    entry.ggr = (row.total_bet || 0) - (row.total_payout || 0)
  }

  const dailyOps = []
  for (const entry of dailyMap.values()) {
    dailyOps.push({
      updateOne: {
        filter: {
          date: entry.date,
          partner_code: entry.partner_code,
          game_code: entry.game_code,
        },
        update: { $set: entry },
        upsert: true,
      },
    })
  }
  for (const existing of existingDailyDocs) {
    const key = `${existing.partner_code}::${existing.game_code}`
    if (!dailyMap.has(key)) {
      dailyOps.push({
        deleteOne: {
          filter: {
            date: dayKey,
            partner_code: existing.partner_code,
            game_code: existing.game_code,
          },
        },
      })
    }
  }
  if (dailyOps.length) {
    await DailyStats.bulkWrite(dailyOps, { ordered: false })
  }

  // Merge DailyPlayerStats
  const dailyPlayerMap = new Map()
  const touchedPlayersMap = new Map()

  const ensureDailyPlayer = (partnerCode, playerKey, gameCode) => {
    touchedPlayersMap.set(`${partnerCode}::${playerKey}`, {
      partner_code: partnerCode,
      player_key: playerKey,
    })
    const key = `${partnerCode}::${playerKey}::${gameCode}`
    if (!dailyPlayerMap.has(key)) {
      dailyPlayerMap.set(key, {
        date: dayKey,
        partner_code: partnerCode,
        player_key: playerKey,
        game_code: gameCode,
        gid: null,
        user_id: null,
        username: playerKey,
        currency: 'INR',
        total_sessions: 0,
        created_sessions: 0,
        active_sessions: 0,
        closed_sessions: 0,
        expired_sessions: 0,
        failed_sessions: 0,
        total_rounds: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        unknown: 0,
        refund_count: 0,
        gross_bet: 0,
        refund_amount: 0,
        total_bet: 0,
        total_payout: 0,
        ggr: 0,
        first_active_at: dateEnd,
        last_active_at: dateStart,
        is_finalized: Boolean(finalized),
      })
    }
    return dailyPlayerMap.get(key)
  }

  for (const row of sessionPlayerAgg) {
    const entry = ensureDailyPlayer(
      row._id.partner_code,
      row._id.player_key,
      row._id.game_code
    )
    if (row.gid) entry.gid = row.gid
    if (row.user_id) entry.user_id = row.user_id
    if (row.username) entry.username = row.username
    if (row.currency) entry.currency = row.currency
    entry.total_sessions = row.total_sessions || 0
    entry.created_sessions = row.created_sessions || 0
    entry.active_sessions = row.active_sessions || 0
    entry.closed_sessions = row.closed_sessions || 0
    entry.expired_sessions = row.expired_sessions || 0
    entry.failed_sessions = row.failed_sessions || 0
    if (row.first_active_at && row.first_active_at < entry.first_active_at) {
      entry.first_active_at = row.first_active_at
    }
    if (row.last_active_at && row.last_active_at > entry.last_active_at) {
      entry.last_active_at = row.last_active_at
    }
  }

  for (const row of eventByPlayerGame) {
    const entry = ensureDailyPlayer(
      row._id.partner_code,
      row._id.player_key,
      row._id.game_code
    )
    if (row.gid) entry.gid = row.gid
    if (row.user_id && !entry.user_id) entry.user_id = row.user_id
    if (row.username) entry.username = row.username
    if (row.currency) entry.currency = row.currency
    entry.total_rounds = row.total_rounds || 0
    entry.wins = row.wins || 0
    entry.losses = row.losses || 0
    entry.draws = row.draws || 0
    entry.unknown = row.unknown || 0
    entry.refund_count = row.refund_count || 0
    entry.gross_bet = row.gross_bet || 0
    entry.refund_amount = row.refund_amount || 0
    entry.total_bet = row.total_bet || 0
    entry.total_payout = row.total_payout || 0
    entry.ggr = (row.total_bet || 0) - (row.total_payout || 0)
    if (row.first_active_at && row.first_active_at < entry.first_active_at) {
      entry.first_active_at = row.first_active_at
    }
    if (row.last_active_at && row.last_active_at > entry.last_active_at) {
      entry.last_active_at = row.last_active_at
    }
  }

  const dailyPlayerOps = []
  for (const entry of dailyPlayerMap.values()) {
    dailyPlayerOps.push({
      updateOne: {
        filter: {
          date: entry.date,
          partner_code: entry.partner_code,
          player_key: entry.player_key,
          game_code: entry.game_code,
        },
        update: { $set: entry },
        upsert: true,
      },
    })
  }
  for (const existing of existingDailyPlayerDocs) {
    touchedPlayersMap.set(`${existing.partner_code}::${existing.player_key}`, {
      partner_code: existing.partner_code,
      player_key: existing.player_key,
    })
    const key = `${existing.partner_code}::${existing.player_key}::${existing.game_code}`
    if (!dailyPlayerMap.has(key)) {
      dailyPlayerOps.push({
        deleteOne: {
          filter: {
            date: dayKey,
            partner_code: existing.partner_code,
            player_key: existing.player_key,
            game_code: existing.game_code,
          },
        },
      })
    }
  }
  if (dailyPlayerOps.length) {
    await DailyPlayerStats.bulkWrite(dailyPlayerOps, { ordered: false })
  }

  await syncPlayerStatsFromDaily(Array.from(touchedPlayersMap.values()))

  return {
    dayKey,
    dailyRows: dailyMap.size,
    dailyPlayerRows: dailyPlayerMap.size,
  }
}

export const runStatsMaintenance = async ({ reconcileAll = false } = {}) => {
  if (maintenanceRunning) {
    return { skipped: true, reason: 'already_running' }
  }

  maintenanceRunning = true
  try {
    const { retentionDays, todayKey, keepFromDayKey, cutoffDate } =
      getRetentionWindow()
    const yesterdayKey = shiftDayKey(todayKey, -1)

    const daysToReconcile = new Set()

    // Always discover raw days older than retention window so they are aggregated before deletion.
    const expiredRawDays = await discoverRawDayKeys({
      sessionMatch: { createdAt: { $lt: cutoffDate } },
      eventMatch: { created_at: { $lt: cutoffDate } },
    })
    for (const d of expiredRawDays) {
      daysToReconcile.add(d)
    }

    if (reconcileAll) {
      const allRawDays = await discoverRawDayKeys()
      for (const d of allRawDays) {
        daysToReconcile.add(d)
      }
    } else {
      // Check if DailyStats is missing earlier days within the active 7-day window.
      const activeRawDays = await discoverRawDayKeys({
        sessionMatch: { createdAt: { $gte: cutoffDate } },
        eventMatch: { created_at: { $gte: cutoffDate } },
      })
      for (const d of activeRawDays) {
        if (d === todayKey || d === yesterdayKey) {
          daysToReconcile.add(d)
        }
      }
    }

    const sortedDays = Array.from(daysToReconcile).sort()
    for (const dayKey of sortedDays) {
      await reconcileDay(dayKey, { finalized: dayKey < keepFromDayKey })
    }

    // Only finalize and prune days strictly older than keepFromDayKey AFTER reconciling them.
    await Promise.all([
      DailyStats.updateMany(
        { date: { $lt: keepFromDayKey }, is_finalized: { $ne: true } },
        { $set: { is_finalized: true } }
      ),
      DailyPlayerStats.updateMany(
        { date: { $lt: keepFromDayKey }, is_finalized: { $ne: true } },
        { $set: { is_finalized: true } }
      ),
    ])

    const [sessionDel, eventDel] = await Promise.all([
      PlayerSession.deleteMany({ createdAt: { $lt: cutoffDate } }),
      SessionEvent.deleteMany({ created_at: { $lt: cutoffDate } }),
    ])

    const result = {
      reconciledDays: sortedDays,
      retentionDays,
      keepFromDayKey,
      cutoffDate: cutoffDate.toISOString(),
      prunedSessions: sessionDel?.deletedCount || 0,
      prunedEvents: eventDel?.deletedCount || 0,
    }

    if (result.prunedSessions > 0 || result.prunedEvents > 0) {
      console.log(
        `[StatsSync] Pruned ${result.prunedSessions} sessions and ${result.prunedEvents} events older than ${keepFromDayKey} (${retentionDays}-day window).`
      )
    }

    return result
  } finally {
    maintenanceRunning = false
  }
}

export const ensureStatsReady = async () => {
  if (!initialSyncPromise) {
    initialSyncPromise = runStatsMaintenance({ reconcileAll: true }).catch(
      (err) => {
        console.error('[StatsSync] Initial maintenance failed:', err.message)
      }
    )
  }
  return initialSyncPromise
}

export const startStatsMaintenance = () => {
  ensureStatsReady()

  if (maintenanceTimer) return maintenanceTimer

  const parsedInterval = Number(process.env.STATS_SYNC_INTERVAL_MS)
  const intervalMs =
    Number.isFinite(parsedInterval) && parsedInterval >= 60_000
      ? parsedInterval
      : DEFAULT_SYNC_INTERVAL_MS

  maintenanceTimer = setInterval(() => {
    runStatsMaintenance({ reconcileAll: false }).catch((err) => {
      console.error('[StatsSync] Periodic maintenance failed:', err.message)
    })
  }, intervalMs)

  if (typeof maintenanceTimer.unref === 'function') {
    maintenanceTimer.unref()
  }

  return maintenanceTimer
}
