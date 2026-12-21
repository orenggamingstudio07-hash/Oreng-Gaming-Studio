import Game from '../model/games.js'
import Operator from '../model/operator.js'
import Settlement from '../model/settlement.js'
import {
  getPlayerHistoryFromOperations,
  getPlayersFromOperations,
  getRevenueFromOperations,
  getSessionStats as fetchOperationsStats,
} from '../services/sessionApi.js'
import {
  SETTLEMENT_CYCLES,
  buildCustomPeriodKey,
  getSettlementCycleWindow,
} from '../utils/settlementPeriod.js'

const handleError = (res, error, statusCode = 500) => {
  res.status(statusCode).json({
    success: false,
    message: error.message,
  })
}

export const getDashboardStats = async (req, res) => {
  try {
    const startOfToday = getSettlementCycleWindow(
      'daily',
      'current',
      new Date(),
      -330
    ).from

    const [
      totalOperators,
      totalGames,
      games,
      overallStatsRes,
      todayStatsRes,
      revenueRes,
      paidSettlementAgg,
    ] = await Promise.all([
      Operator.countDocuments(),
      Game.countDocuments(),
      Game.find()
        .select('name code category status')
        .sort({ sortOrder: 1, createdAt: -1 })
        .limit(5),
      fetchOperationsStats().catch(() => null),
      fetchOperationsStats({ from: startOfToday.toISOString() }).catch(
        () => null
      ),
      getRevenueFromOperations().catch(() => null),
      Settlement.aggregate([
        { $match: { paymentStatus: 'paid' } },
        {
          $group: {
            _id: null,
            totalPaidRevenue: { $sum: { $ifNull: ['$ggrFee', 0] } },
            paidCount: { $sum: 1 },
          },
        },
      ]).catch(() => []),
    ])

    const overallSummary = overallStatsRes?.data?.summary || {}
    const todaySummary = todayStatsRes?.data?.summary || {}
    const totalBet = Number(overallSummary.totalBet || 0)
    const totalPayout = Number(overallSummary.totalPayout || 0)

    const share = games.length ? Math.round(100 / games.length) : 0
    const fallbackTopGames = games.map((game) => ({
      name: game.name,
      code: game.code,
      percentage: share,
      revenue: 0,
    }))

    const opsRevenueChart = revenueRes?.data?.revenueChart || []
    const opsTopGames = revenueRes?.data?.topGames || []

    res.status(200).json({
      success: true,
      stats: {
        totalOperators,
        totalGames,
        totalPlayers: Number(overallSummary.uniquePlayers || 0),
        totalRevenue: Math.round((totalBet - totalPayout) * 100) / 100,
        paidSettlementRevenue:
          Math.round(Number(paidSettlementAgg?.[0]?.totalPaidRevenue || 0) * 100) /
          100,
        paidSettlementsCount: Number(paidSettlementAgg?.[0]?.paidCount || 0),
        betsToday: Number(todaySummary.totalBet || 0),
        winsToday: Number(todaySummary.totalPayout || 0),
        activeSessions: Number(overallSummary.activeSessions || 0),
        apiCalls: Number(overallSummary.totalRounds || 0),
        trends: {
          totalOperators: 0,
          totalGames: 0,
          totalPlayers: 0,
          totalRevenue: Number(revenueRes?.data?.stats?.monthlyGrowth || 0),
          betsToday: 0,
          winsToday: 0,
          activeSessions: 0,
          apiCalls: 0,
        },
      },
      revenueChart: opsRevenueChart,
      topGames: opsTopGames.length ? opsTopGames : fallbackTopGames,
      recentTransactions: [],
      liveActivity: [],
      games,
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getPlayers = async (req, res) => {
  try {
    const params = {}
    if (req.query.operatorId) params.operatorId = req.query.operatorId
    if (req.query.search) params.search = req.query.search

    const [{ data }, operators] = await Promise.all([
      getPlayersFromOperations(params),
      Operator.find().select('partner_code operator_name').lean(),
    ])

    const operatorNameMap = new Map(
      operators.map((op) => [op.partner_code, op.operator_name])
    )

    const players = (data?.players || []).map((player) => ({
      ...player,
      operatorName: operatorNameMap.get(player.operator) || player.operator,
      joined: player.joinedAt
        ? new Date(player.joinedAt).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : '—',
    }))

    res.status(200).json({
      success: true,
      count: players.length,
      players,
    })
  } catch (error) {
    const status = error.response?.status || 500
    const message = error.response?.data?.message || error.message
    res.status(status).json({
      success: false,
      message,
    })
  }
}

export const getPlayerHistory = async (req, res) => {
  try {
    const params = {}
    for (const key of [
      'playerKey',
      'playerId',
      'operatorId',
      'gameCode',
      'result',
      'gameType',
      'from',
      'to',
      'page',
      'limit',
    ]) {
      if (req.query[key] !== undefined && req.query[key] !== '') {
        params[key] = req.query[key]
      }
    }

    if (!params.playerKey && !params.playerId) {
      return res.status(400).json({
        success: false,
        message: 'playerKey or playerId query parameter is required',
      })
    }

    const [{ data }, operators, games] = await Promise.all([
      getPlayerHistoryFromOperations(params),
      Operator.find().select('partner_code operator_name').lean(),
      Game.find()
        .select('name code slug thumbnail category metadata')
        .lean(),
    ])

    const operatorNameMap = new Map(
      operators.map((op) => [op.partner_code, op.operator_name])
    )

    const gameInfoMap = new Map()
    for (const game of games) {
      const entry = {
        gameId: String(game._id),
        name: game.name,
        code: game.code,
        thumbnail: game.thumbnail || '',
        category: game.category || 'OTHER',
      }
      if (game.code) gameInfoMap.set(String(game.code).trim().toUpperCase(), entry)
      if (game.slug) gameInfoMap.set(String(game.slug).trim().toUpperCase(), entry)
      if (game.metadata?.gid !== undefined && game.metadata?.gid !== null) {
        gameInfoMap.set(String(game.metadata.gid).trim().toUpperCase(), entry)
      }
    }

    const resolveGameInfo = (codeOrGid, fallbackName = null) => {
      const upper = String(codeOrGid || '').trim().toUpperCase()
      const matched = upper ? gameInfoMap.get(upper) : null
      if (matched) return matched
      return {
        gameId: null,
        name: fallbackName || codeOrGid || 'Unknown Game',
        code: codeOrGid || '—',
        thumbnail: '',
        category: 'OTHER',
      }
    }

    const rawPlayer = data?.player || {}
    const player = {
      ...rawPlayer,
      operatorName:
        operatorNameMap.get(rawPlayer.operator) || rawPlayer.operator || '—',
      operatorDetails: (rawPlayer.operators || []).map((code) => ({
        code,
        name: operatorNameMap.get(code) || code,
      })),
    }

    const byGame = (data?.byGame || []).map((item) => {
      const info =
        resolveGameInfo(item.gameCode) ||
        resolveGameInfo(item.gid)
      return {
        ...item,
        gameId: info.gameId,
        gameName: info.name,
        thumbnail: info.thumbnail,
        category: info.category,
      }
    })

    const rounds = (data?.rounds || []).map((round) => {
      const info = resolveGameInfo(round.gameCode, round.gameName)
      return {
        ...round,
        gameId: info.gameId,
        gameName: info.name || round.gameName || round.gameCode,
        operatorName:
          operatorNameMap.get(round.operatorId) || round.operatorId || '—',
      }
    })

    res.status(200).json({
      success: true,
      player,
      overall: data?.overall || {},
      byGame,
      byDay: data?.byDay || [],
      rounds,
      roundSummary: data?.roundSummary || {},
      pagination: data?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    })
  } catch (error) {
    const status = error.response?.status || 500
    const message = error.response?.data?.message || error.message
    res.status(status).json({
      success: false,
      message,
    })
  }
}

export const getTransactions = async (req, res) => {
  try {
    res.status(200).json({
      success: true,
      count: 0,
      transactions: [],
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getWallet = async (req, res) => {
  try {
    const operators = await Operator.find()
      .select('operator_name partner_code status')
      .sort({ createdAt: -1 })

    const wallets = operators.map((operator) => ({
      id: operator._id,
      operator: operator.operator_name || operator.partner_code,
      balance: 0,
      locked: 0,
      available: 0,
      status: operator.status,
    }))

    res.status(200).json({
      success: true,
      summary: {
        totalBalance: 0,
        depositsToday: 0,
        withdrawalsToday: 0,
        pendingRequests: 0,
      },
      wallets,
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getRevenue = async (req, res) => {
  try {
    const params = {}
    if (req.query.operatorId) params.operatorId = req.query.operatorId
    if (req.query.from) params.from = req.query.from
    if (req.query.to) params.to = req.query.to

    const [revenueRes, operators, games] = await Promise.all([
      getRevenueFromOperations(params),
      Operator.find()
        .select('partner_code operator_name status ggr settlement_cycle')
        .sort({ createdAt: -1 })
        .lean(),
      Game.find().select('name code').sort({ sortOrder: 1, createdAt: -1 }).lean(),
    ])

    const opsData = revenueRes?.data || {}
    const operatorInfoMap = new Map(
      operators.map((op) => [op.partner_code, op])
    )
    const gameNameMap = new Map(
      games.map((g) => [String(g.code || '').toUpperCase(), g.name])
    )

    const opsByOperator = Array.isArray(opsData.byOperator)
      ? opsData.byOperator
      : []
    const opsOperatorMap = new Map(
      opsByOperator.map((item) => [item.operatorId, item])
    )

    const targetOperators = params.operatorId
      ? operators.filter(
          (op) => op.partner_code === String(params.operatorId).trim().toUpperCase()
        )
      : operators

    const mergedByOperator = targetOperators.map((op) => {
      const stats = opsOperatorMap.get(op.partner_code)
      const revenue = stats?.revenue ?? 0
      const ggrRate = Number(op.ggr ?? 0)
      const ggrAmount = Math.round(revenue * (ggrRate / 100) * 100) / 100
      return {
        operatorId: op.partner_code,
        operatorName: op.operator_name || op.partner_code,
        status: op.status,
        ggrRate,
        ggrAmount,
        settlementCycle: op.settlement_cycle || 'monthly',
        totalBet: stats?.totalBet ?? 0,
        totalPayout: stats?.totalPayout ?? 0,
        revenue,
        rtp: stats?.rtp ?? 0,
        rounds: stats?.rounds ?? 0,
        players: stats?.players ?? 0,
        share: stats?.share ?? 0,
      }
    })

    // Include any operators present in session events even if deleted from Operator collection
    for (const item of opsByOperator) {
      if (!operatorInfoMap.has(item.operatorId)) {
        mergedByOperator.push({
          ...item,
          operatorName: item.operatorId,
          status: 'inactive',
          ggrRate: 0,
          ggrAmount: 0,
          settlementCycle: 'monthly',
        })
      }
    }

    mergedByOperator.sort(
      (a, b) => b.revenue - a.revenue || b.totalBet - a.totalBet
    )

    const topGames = Array.isArray(opsData.topGames) && opsData.topGames.length
      ? opsData.topGames.map((g) => ({
          ...g,
          name: gameNameMap.get(String(g.code || '').toUpperCase()) || g.name,
        }))
      : games.slice(0, 5).map((game) => ({
          name: game.name,
          code: game.code,
          percentage: games.length ? Math.round(100 / Math.min(5, games.length)) : 0,
          revenue: 0,
          bets: 0,
          payouts: 0,
          rounds: 0,
        }))

    const byGame = Array.isArray(opsData.byGame)
      ? opsData.byGame.map((g) => ({
          ...g,
          name: gameNameMap.get(String(g.code || '').toUpperCase()) || g.name,
        }))
      : []

    const totalGgrAmount =
      Math.round(
        mergedByOperator.reduce((sum, o) => sum + (Number(o.ggrAmount) || 0), 0) *
          100
      ) / 100

    const stats = {
      ...(opsData.stats || {
        totalRevenue: 0,
        monthlyGrowth: 0,
        operatorRevenue: 0,
        gameRevenue: 0,
        totalBet: 0,
        totalPayout: 0,
        totalRounds: 0,
        activeOperators: 0,
        rtp: 0,
        trends: {
          totalRevenue: 0,
          monthlyGrowth: 0,
          operatorRevenue: 0,
          gameRevenue: 0,
        },
      }),
      totalGgrAmount,
    }

    res.status(200).json({
      success: true,
      stats,
      revenueChart: opsData.revenueChart || [],
      byOperator: mergedByOperator,
      byGame,
      topGames,
    })
  } catch (error) {
    const status = error.response?.status || 503
    const message =
      error.response?.data?.message ||
      error.message ||
      'Failed to load revenue from operations service'
    res.status(status).json({
      success: false,
      message,
    })
  }
}

export const getSettlementReport = async (req, res) => {
  try {
    const period =
      req.query.period === 'previous' || req.query.period === 'custom'
        ? req.query.period
        : 'current'
    const cycleFilter = req.query.settlementCycle
      ? String(req.query.settlementCycle).trim().toLowerCase().replace(/[\s-]+/g, '_')
      : ''
    const operatorFilter = req.query.operatorId
      ? String(req.query.operatorId).trim().toUpperCase()
      : ''
    const statusFilter = req.query.status
      ? String(req.query.status).trim().toLowerCase()
      : ''
    const tzOffsetRaw = Number(req.query.tzOffset)
    const tzOffset = Number.isFinite(tzOffsetRaw) ? tzOffsetRaw : -330

    const operatorQuery = {}
    if (operatorFilter) operatorQuery.partner_code = operatorFilter
    if (statusFilter) operatorQuery.status = statusFilter
    if (cycleFilter && SETTLEMENT_CYCLES.includes(cycleFilter)) {
      operatorQuery.settlement_cycle =
        cycleFilter === 'monthly'
          ? { $in: ['monthly', null] }
          : cycleFilter
    }

    const operators = await Operator.find(operatorQuery)
      .select('partner_code operator_name status ggr settlement_cycle')
      .sort({ createdAt: -1 })
      .lean()

    const now = new Date()
    const customFrom = req.query.from ? new Date(req.query.from) : null
    const customTo = req.query.to ? new Date(req.query.to) : null
    const hasValidCustomFrom = customFrom && !Number.isNaN(customFrom.getTime())
    const hasValidCustomTo = customTo && !Number.isNaN(customTo.getTime())

    const windowByKey = new Map()
    if (period === 'custom') {
      const fromDate = hasValidCustomFrom ? customFrom : null
      const toDate = hasValidCustomTo ? customTo : null
      windowByKey.set('custom', {
        from: fromDate,
        to: toDate,
        periodStart: fromDate,
        periodEnd: toDate,
        nextSettlementAt: null,
        periodKey: buildCustomPeriodKey(fromDate, toDate, tzOffset),
      })
    } else {
      const uniqueCycles = new Set(
        operators.map((op) =>
          SETTLEMENT_CYCLES.includes(op.settlement_cycle)
            ? op.settlement_cycle
            : 'monthly'
        )
      )
      for (const cycle of uniqueCycles) {
        windowByKey.set(
          cycle,
          getSettlementCycleWindow(cycle, period, now, tzOffset)
        )
      }
    }

    const operatorIds = operators.map((op) => op.partner_code)
    const periodKeys = Array.from(
      new Set(
        Array.from(windowByKey.values())
          .map((w) => w.periodKey)
          .filter(Boolean)
      )
    )

    const [savedSettlements, revenueByKey] = await Promise.all([
      operatorIds.length && periodKeys.length
        ? Settlement.find({
            operatorId: { $in: operatorIds },
            periodKey: { $in: periodKeys },
          }).lean()
        : [],
      ...Array.from(windowByKey.entries()).map(async ([key, win]) => {
        const params = {}
        if (operatorFilter) params.operatorId = operatorFilter
        if (win.from) params.from = win.from.toISOString()
        if (win.to) params.to = win.to.toISOString()

        const revRes = await getRevenueFromOperations(params)
        const list = Array.isArray(revRes?.data?.byOperator)
          ? revRes.data.byOperator
          : []
        return [key, new Map(list.map((item) => [item.operatorId, item]))]
      }),
    ]).then(([settlementDocs, ...revEntries]) => {
      const revMap = new Map(revEntries)
      return [settlementDocs, revMap]
    })

    const savedMap = new Map(
      savedSettlements.map((doc) => [`${doc.operatorId}::${doc.periodKey}`, doc])
    )

    const byCycleMap = new Map(
      SETTLEMENT_CYCLES.map((cycle) => [
        cycle,
        {
          cycle,
          operatorCount: 0,
          paidCount: 0,
          unpaidCount: 0,
          rounds: 0,
          totalBet: 0,
          totalPayout: 0,
          totalGgr: 0,
          totalGgrFee: 0,
          paidGgrFee: 0,
          unpaidGgrFee: 0,
          totalOperatorNet: 0,
        },
      ])
    )

    const allRows = operators.map((op) => {
      const cycle = SETTLEMENT_CYCLES.includes(op.settlement_cycle)
        ? op.settlement_cycle
        : 'monthly'
      const lookupKey = period === 'custom' ? 'custom' : cycle
      const win = windowByKey.get(lookupKey) || {}
      const stats = revenueByKey.get(lookupKey)?.get(op.partner_code)
      const periodKey = win.periodKey || `${lookupKey}:all`
      const saved = savedMap.get(`${op.partner_code}::${periodKey}`)
      const paymentStatus = saved?.paymentStatus === 'paid' ? 'paid' : 'unpaid'

      const totalBet = Math.round(Number(stats?.totalBet ?? 0) * 100) / 100
      const totalPayout = Math.round(Number(stats?.totalPayout ?? 0) * 100) / 100
      const ggr = Math.round(Number(stats?.revenue ?? 0) * 100) / 100
      const ggrRate = Number(op.ggr ?? 0)
      const ggrFee = Math.round(ggr * (ggrRate / 100) * 100) / 100
      const operatorNet = Math.round((ggr - ggrFee) * 100) / 100
      const rounds = Number(stats?.rounds ?? 0)
      const players = Number(stats?.players ?? 0)
      const rtp = Number(stats?.rtp ?? 0)

      const cycleBucket = byCycleMap.get(cycle)
      if (cycleBucket) {
        cycleBucket.operatorCount += 1
        if (paymentStatus === 'paid') {
          cycleBucket.paidCount += 1
          cycleBucket.paidGgrFee += ggrFee
        } else {
          cycleBucket.unpaidCount += 1
          cycleBucket.unpaidGgrFee += ggrFee
        }
        cycleBucket.rounds += rounds
        cycleBucket.totalBet += totalBet
        cycleBucket.totalPayout += totalPayout
        cycleBucket.totalGgr += ggr
        cycleBucket.totalGgrFee += ggrFee
        cycleBucket.totalOperatorNet += operatorNet
      }

      return {
        operatorId: op.partner_code,
        operatorName: op.operator_name || op.partner_code,
        status: op.status,
        settlementCycle: cycle,
        periodKey,
        periodStart: win.periodStart ? win.periodStart.toISOString() : null,
        periodEnd: win.periodEnd ? win.periodEnd.toISOString() : null,
        nextSettlementAt: win.nextSettlementAt
          ? win.nextSettlementAt.toISOString()
          : null,
        paymentStatus,
        paidAt: saved?.paidAt ? new Date(saved.paidAt).toISOString() : null,
        paidBy: saved?.paidBy || null,
        notes: saved?.notes || '',
        players,
        rounds,
        totalBet,
        totalPayout,
        rtp,
        ggr,
        ggrRate,
        ggrFee,
        operatorNet,
      }
    })

    const paymentFilter = req.query.paymentStatus
      ? String(req.query.paymentStatus).trim().toLowerCase()
      : ''
    const rows =
      paymentFilter === 'paid' || paymentFilter === 'unpaid'
        ? allRows.filter((r) => r.paymentStatus === paymentFilter)
        : allRows

    rows.sort((a, b) => b.ggrFee - a.ggrFee || b.ggr - a.ggr || b.totalBet - a.totalBet)

    let totalBet = 0
    let totalPayout = 0
    let totalGgr = 0
    let totalGgrFee = 0
    let paidGgrFee = 0
    let unpaidGgrFee = 0
    let paidCount = 0
    let unpaidCount = 0
    let totalOperatorNet = 0
    let totalRounds = 0

    for (const r of rows) {
      totalBet += r.totalBet
      totalPayout += r.totalPayout
      totalGgr += r.ggr
      totalGgrFee += r.ggrFee
      if (r.paymentStatus === 'paid') {
        paidCount += 1
        paidGgrFee += r.ggrFee
      } else {
        unpaidCount += 1
        unpaidGgrFee += r.ggrFee
      }
      totalOperatorNet += r.operatorNet
      totalRounds += r.rounds
    }

    const byCycle = Array.from(byCycleMap.values()).map((c) => ({
      ...c,
      totalBet: Math.round(c.totalBet * 100) / 100,
      totalPayout: Math.round(c.totalPayout * 100) / 100,
      totalGgr: Math.round(c.totalGgr * 100) / 100,
      totalGgrFee: Math.round(c.totalGgrFee * 100) / 100,
      paidGgrFee: Math.round(c.paidGgrFee * 100) / 100,
      unpaidGgrFee: Math.round(c.unpaidGgrFee * 100) / 100,
      totalOperatorNet: Math.round(c.totalOperatorNet * 100) / 100,
    }))

    res.status(200).json({
      success: true,
      period,
      summary: {
        operatorCount: rows.length,
        paidCount,
        unpaidCount,
        totalRounds,
        totalBet: Math.round(totalBet * 100) / 100,
        totalPayout: Math.round(totalPayout * 100) / 100,
        totalGgr: Math.round(totalGgr * 100) / 100,
        totalGgrFee: Math.round(totalGgrFee * 100) / 100,
        paidGgrFee: Math.round(paidGgrFee * 100) / 100,
        unpaidGgrFee: Math.round(unpaidGgrFee * 100) / 100,
        totalOperatorNet: Math.round(totalOperatorNet * 100) / 100,
        rtp:
          totalBet > 0
            ? Math.round((totalPayout / totalBet) * 10000) / 100
            : 0,
      },
      byCycle,
      settlements: rows,
    })
  } catch (error) {
    const status = error.response?.status || 503
    const message =
      error.response?.data?.message ||
      error.message ||
      'Failed to load settlement report'
    res.status(status).json({
      success: false,
      message,
    })
  }
}

export const updateSettlementStatus = async (req, res) => {
  try {
    const {
      operatorId: rawOperatorId,
      settlementCycle: rawCycle,
      periodKey: rawPeriodKey,
      periodStart,
      periodEnd,
      paymentStatus: rawPaymentStatus,
      paidBy,
      notes,
      ggr,
      ggrRate,
      ggrFee,
      operatorNet,
    } = req.body

    const operatorId = String(rawOperatorId || '').trim().toUpperCase()
    const periodKey = String(rawPeriodKey || '').trim()
    const paymentStatus = String(rawPaymentStatus || '').trim().toLowerCase()

    if (!operatorId || !periodKey) {
      return res.status(400).json({
        success: false,
        message: 'operatorId and periodKey are required',
      })
    }

    if (paymentStatus !== 'paid' && paymentStatus !== 'unpaid') {
      return res.status(400).json({
        success: false,
        message: 'paymentStatus must be either "paid" or "unpaid"',
      })
    }

    const cycleNormalized = String(rawCycle || 'monthly')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_')
    const settlementCycle = [...SETTLEMENT_CYCLES, 'custom'].includes(cycleNormalized)
      ? cycleNormalized
      : 'monthly'

    const updateDoc = {
      operatorId,
      settlementCycle,
      periodKey,
      paymentStatus,
      paidAt: paymentStatus === 'paid' ? new Date() : null,
      paidBy:
        paymentStatus === 'paid'
          ? paidBy
            ? String(paidBy).trim()
            : 'Admin'
          : null,
    }

    if (periodStart) {
      const d = new Date(periodStart)
      if (!Number.isNaN(d.getTime())) updateDoc.periodStart = d
    }
    if (periodEnd) {
      const d = new Date(periodEnd)
      if (!Number.isNaN(d.getTime())) updateDoc.periodEnd = d
    }
    if (notes !== undefined) updateDoc.notes = String(notes).trim()
    if (ggr !== undefined) updateDoc.ggr = Number(ggr) || 0
    if (ggrRate !== undefined) updateDoc.ggrRate = Number(ggrRate) || 0
    if (ggrFee !== undefined) updateDoc.ggrFee = Number(ggrFee) || 0
    if (operatorNet !== undefined) updateDoc.operatorNet = Number(operatorNet) || 0

    const settlement = await Settlement.findOneAndUpdate(
      { operatorId, periodKey },
      { $set: updateDoc },
      { new: true, upsert: true, runValidators: true }
    ).lean()

    res.status(200).json({
      success: true,
      message: `Settlement marked as ${paymentStatus}`,
      settlement,
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to update settlement status',
    })
  }
}

export const getSettlementHistory = async (req, res) => {
  try {
    const rawStatus = req.query.paymentStatus
      ? String(req.query.paymentStatus).trim().toLowerCase()
      : 'paid'
    const operatorFilter = req.query.operatorId
      ? String(req.query.operatorId).trim().toUpperCase()
      : ''
    const cycleFilter = req.query.settlementCycle
      ? String(req.query.settlementCycle)
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, '_')
      : ''
    const q = req.query.q ? String(req.query.q).trim().toLowerCase() : ''

    const filter = {}
    if (rawStatus === 'paid' || rawStatus === 'unpaid') {
      filter.paymentStatus = rawStatus
    }
    if (operatorFilter) {
      filter.operatorId = operatorFilter
    }
    if (
      cycleFilter &&
      [...SETTLEMENT_CYCLES, 'custom'].includes(cycleFilter)
    ) {
      filter.settlementCycle = cycleFilter
    }

    const dateRange = {}
    if (req.query.from) {
      const d = new Date(req.query.from)
      if (!Number.isNaN(d.getTime())) dateRange.$gte = d
    }
    if (req.query.to) {
      const d = new Date(req.query.to)
      if (!Number.isNaN(d.getTime())) dateRange.$lte = d
    }
    if (Object.keys(dateRange).length) {
      const dateField = rawStatus === 'paid' ? 'paidAt' : 'updatedAt'
      filter[dateField] = dateRange
    }

    const [docs, operators] = await Promise.all([
      Settlement.find(filter).sort({ paidAt: -1, updatedAt: -1 }).lean(),
      Operator.find()
        .select('partner_code operator_name status')
        .lean(),
    ])

    const operatorMap = new Map(
      operators.map((op) => [op.partner_code, op])
    )

    let settlements = docs.map((doc) => {
      const op = operatorMap.get(doc.operatorId)
      return {
        ...doc,
        operatorName: op?.operator_name || doc.operatorId,
        operatorStatus: op?.status || 'inactive',
      }
    })

    if (q) {
      settlements = settlements.filter((item) => {
        return (
          String(item.operatorName || '').toLowerCase().includes(q) ||
          String(item.operatorId || '').toLowerCase().includes(q) ||
          String(item.periodKey || '').toLowerCase().includes(q) ||
          String(item.paidBy || '').toLowerCase().includes(q)
        )
      })
    }

    let totalGgr = 0
    let totalGgrFee = 0
    let totalOperatorNet = 0

    for (const s of settlements) {
      totalGgr += Number(s.ggr || 0)
      totalGgrFee += Number(s.ggrFee || 0)
      totalOperatorNet += Number(s.operatorNet || 0)
    }

    res.status(200).json({
      success: true,
      summary: {
        count: settlements.length,
        totalGgr: Math.round(totalGgr * 100) / 100,
        totalGgrFee: Math.round(totalGgrFee * 100) / 100,
        totalOperatorNet: Math.round(totalOperatorNet * 100) / 100,
      },
      settlements,
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getAnalytics = async (req, res) => {
  try {
    const [totalGames, totalOperators] = await Promise.all([
      Game.countDocuments(),
      Operator.countDocuments(),
    ])

    res.status(200).json({
      success: true,
      stats: {
        dailyActiveUsers: 0,
        sessionsToday: 0,
        gamesPlayed: 0,
        growthRate: 0,
        trends: {
          dailyActiveUsers: 0,
          sessionsToday: 0,
          gamesPlayed: 0,
          growthRate: 0,
        },
      },
      metrics: [
        { metric: 'Total Games', value: String(totalGames), change: '—' },
        { metric: 'Total Operators', value: String(totalOperators), change: '—' },
        { metric: 'Daily Active Users', value: '0', change: '—' },
        { metric: 'Avg Session Duration', value: '—', change: '—' },
        { metric: 'Conversion Rate', value: '—', change: '—' },
        { metric: 'Retention (7-day)', value: '—', change: '—' },
      ],
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getApiLogs = async (req, res) => {
  try {
    res.status(200).json({
      success: true,
      count: 0,
      logs: [],
    })
  } catch (error) {
    handleError(res, error)
  }
}
