import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import mongoose from 'mongoose'

import { getAdminRounds } from '../controllers/adminSessionController.js'
import { creditTransfer } from '../controllers/walletController.js'
import DailyPlayerStats from '../model/dailyPlayerStats.js'
import DailyStats from '../model/dailyStats.js'
import PlayerSession from '../model/playerSession.js'
import PlayerStats from '../model/playerStats.js'
import SessionEvent from '../model/sessionEvent.js'

const startJsonServer = async (handler) => {
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const rawBody = Buffer.concat(chunks).toString('utf8')
    let jsonBody = {}
    if (rawBody) {
      try {
        jsonBody = JSON.parse(rawBody)
      } catch {
        jsonBody = {}
      }
    }
    await handler(req, res, jsonBody)
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return {
    server,
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

const makeRes = () => {
  const res = { statusCode: 200, body: null }
  res.status = (code) => {
    res.statusCode = code
    return res
  }
  res.json = (data) => {
    res.body = data
    return res
  }
  return res
}

test('two-step multiplayer round deduplicates repeated bet on win credit and matches round summary', async () => {
  const operatorBalances = new Map([
    ['p1', 34845.6],
    ['p2', 5000],
  ])
  const callbackPayloads = []
  const processedTranids = new Map()

  const operatorServer = await startJsonServer(async (req, res, body) => {
    callbackPayloads.push(body)

    if (processedTranids.has(body.tranid)) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({ status: true, message: processedTranids.get(body.tranid) })
      )
      return
    }

    // Mimic a two-entry transaction bug on an external wallet if a two-step win call arrives with both bet > 0 and win > 0
    if (body.roundid === 'match_test_1' && Number(body.bet) > 0 && Number(body.win) > 0) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          status: false,
          message:
            "Failed: Cannot call 'create()' with a session and multiple documents unless 'ordered: true' is set",
        })
      )
      return
    }

    const current = operatorBalances.get(body.user_id) ?? 0
    const next = Math.round((current - Number(body.bet || 0) + Number(body.win || 0)) * 100) / 100
    operatorBalances.set(body.user_id, next)
    processedTranids.set(body.tranid, next)

    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: true, message: next }))
  })

  const backendServer = await startJsonServer(async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        operator: {
          partner_code: 'ALPHA-TEST',
          status: 'active',
          private_api_key: 'test-private-key',
          allowed_callback_domains: [],
        },
      })
    )
  })

  const prevBackendUrl = process.env.BACKEND_API_URL
  const prevInternalKey = process.env.INTERNAL_SERVICE_KEY
  process.env.BACKEND_API_URL = backendServer.url
  process.env.INTERNAL_SERVICE_KEY = ''

  const operatorId = new mongoose.Types.ObjectId()
  const sessionDocs = [
    {
      _id: new mongoose.Types.ObjectId(),
      operator_id: operatorId,
      partner_code: 'ALPHA-TEST',
      user_id: 'p1',
      username: 'player_one',
      currency: 'INR',
      gid: '1001',
      status: 'active',
      session_token: 'tok-p1',
      callback_url: `${operatorServer.url}/callback`,
      metadata: { game_code: 'LUDO', game_name: 'Ludo' },
      createdAt: new Date(),
    },
    {
      _id: new mongoose.Types.ObjectId(),
      operator_id: operatorId,
      partner_code: 'ALPHA-TEST',
      user_id: 'p2',
      username: 'player_two',
      currency: 'INR',
      gid: '1001',
      status: 'active',
      session_token: 'tok-p2',
      callback_url: `${operatorServer.url}/callback`,
      metadata: { game_code: 'LUDO', game_name: 'Ludo' },
      createdAt: new Date(),
    },
  ]
  const eventDocs = []

  const orig = {
    psFindOne: PlayerSession.findOne,
    psFind: PlayerSession.find,
    seCreate: SessionEvent.create,
    seFind: SessionEvent.find,
    dsUpdateOne: DailyStats.updateOne,
    dpsUpdateOne: DailyPlayerStats.updateOne,
    plUpdateOne: PlayerStats.updateOne,
  }

  try {
    PlayerSession.findOne = (filter) => ({
      select: async () =>
        sessionDocs.find((s) => s.session_token === filter.session_token) || null,
    })

    PlayerSession.find = (filter = {}) => {
      const ids = filter._id?.$in?.map(String) || []
      const rows = ids.length
        ? sessionDocs.filter((s) => ids.includes(String(s._id)))
        : sessionDocs
      return {
        select: () => ({ lean: async () => rows }),
      }
    }

    SessionEvent.create = async (doc) => {
      const created = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        created_at: doc.created_at || new Date(),
      }
      eventDocs.push(created)
      return created
    }

    SessionEvent.find = (filter = {}) => {
      const filtered = eventDocs.filter((ev) => {
        if (filter.event_type && ev.event_type !== filter.event_type) return false
        if (
          filter['event_data.opType'] !== undefined &&
          ev.event_data?.opType !== filter['event_data.opType']
        ) {
          return false
        }
        if (
          filter['event_data.status'] !== undefined &&
          ev.event_data?.status !== filter['event_data.status']
        ) {
          return false
        }
        if (
          filter['event_data.partner_code'] &&
          ev.event_data?.partner_code !== filter['event_data.partner_code']
        ) {
          return false
        }
        if (
          filter['event_data.roundid'] &&
          ev.event_data?.roundid !== filter['event_data.roundid']
        ) {
          return false
        }
        if (
          filter['event_data.tranid']?.$ne &&
          ev.event_data?.tranid === filter['event_data.tranid'].$ne
        ) {
          return false
        }
        if (Array.isArray(filter.$or)) {
          const matchesAny = filter.$or.some((clause) => {
            if (clause.session_id) {
              return String(ev.session_id) === String(clause.session_id)
            }
            if (clause['event_data.user_id']) {
              return ev.event_data?.user_id === clause['event_data.user_id']
            }
            return false
          })
          if (!matchesAny) return false
        } else if (
          filter.session_id &&
          String(ev.session_id) !== String(filter.session_id)
        ) {
          return false
        }
        return true
      })

      const chain = {
        sort: () => chain,
        select: () => chain,
        lean: async () => [...filtered].sort((a, b) => b.created_at - a.created_at),
      }
      return chain
    }

    DailyStats.updateOne = async () => ({ acknowledged: true })
    DailyPlayerStats.updateOne = async () => ({ acknowledged: true })
    PlayerStats.updateOne = async () => ({ acknowledged: true })

    // 1. Call 1: Entry-fee debit at match start
    const call1Res = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p1',
          bet: 100,
          win: 0,
          game_type: 'spin',
          ttype: 1,
          roundid: 'match_test_1',
          tranid: 'roomfee_1',
        },
      },
      call1Res
    )
    assert.equal(call1Res.statusCode, 200)
    assert.equal(call1Res.body.status, true)
    assert.equal(call1Res.body.message, 34745.6)

    // 2. Call 2: Winner credit at match end (same roundid, repeated bet: 100 alongside win: 180)
    const call2Res = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p1',
          bet: 100,
          win: 180,
          game_type: 'spin',
          ttype: 1,
          roundid: 'match_test_1',
          tranid: 'txn_1',
        },
      },
      call2Res
    )
    assert.equal(call2Res.statusCode, 200)
    assert.equal(call2Res.body.status, true)
    assert.equal(call2Res.body.message, 34925.6) // 34845.60 - 100 + 180 = 34925.60 (+80 net)

    // Verify outbound callback on Call 2 sent bet: 0, win: 180
    assert.equal(callbackPayloads[0].bet, 100)
    assert.equal(callbackPayloads[0].win, 0)
    assert.equal(callbackPayloads[1].bet, 0)
    assert.equal(callbackPayloads[1].win, 180)

    // 3. Second player in the same match roundid is NOT deduplicated against player 1
    const p2Res = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 100,
          win: 0,
          game_type: 'spin',
          ttype: 1,
          roundid: 'match_test_1',
          tranid: 'roomfee_p2',
        },
      },
      p2Res
    )
    assert.equal(p2Res.statusCode, 200)
    assert.equal(p2Res.body.message, 4900)

    // 4. Single-call atomic slot round (no prior debit) still sends full bet & win
    const atomicRes = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 50,
          win: 120,
          game_type: 'spin',
          ttype: 1,
          roundid: 'slot_single_1',
          tranid: 'slot_txn_1',
        },
      },
      atomicRes
    )
    assert.equal(atomicRes.statusCode, 200)
    assert.equal(atomicRes.body.message, 4970)
    assert.equal(callbackPayloads[3].bet, 50)
    assert.equal(callbackPayloads[3].win, 120)

    // 4b. Explicit game_type: "bet" and "win" two-step round
    const betTypeRes = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 25,
          win: 0,
          game_type: 'bet',
          ttype: 1,
          roundid: 'match_test_bet_win',
          tranid: 'bw_1',
        },
      },
      betTypeRes
    )
    assert.equal(betTypeRes.statusCode, 200)
    assert.equal(betTypeRes.body.message, 4945)

    const winTypeRes = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 0,
          win: 60,
          game_type: 'win',
          ttype: 1,
          roundid: 'match_test_bet_win',
          tranid: 'bw_2',
        },
      },
      winTypeRes
    )
    assert.equal(winTypeRes.statusCode, 200)
    assert.equal(winTypeRes.body.message, 5005)

    // 4c. Explicit game_type: "tip"
    const tipTypeRes = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 5,
          win: 0,
          game_type: 'tip',
          ttype: 1,
          roundid: 'tip_test_1',
          tranid: 'tip_1',
        },
      },
      tipTypeRes
    )
    assert.equal(tipTypeRes.statusCode, 200)
    assert.equal(tipTypeRes.body.message, 5000)

    // 4d. Explicit game_type: "commission" (table game rake/commission)
    const commTypeRes = makeRes()
    await creditTransfer(
      {
        headers: {},
        body: {
          token: 'tok-p2',
          bet: 10,
          win: 0,
          game_type: 'commission',
          ttype: 1,
          roundid: 'table_comm_1',
          tranid: 'comm_1',
        },
      },
      commTypeRes
    )
    assert.equal(commTypeRes.statusCode, 200)
    assert.equal(commTypeRes.body.message, 4990)

    // 5. Verify round summary aggregation in getAdminRounds
    const roundsRes = makeRes()
    await getAdminRounds({ headers: {}, query: {} }, roundsRes)
    assert.equal(roundsRes.statusCode, 200)

    const p1Round = roundsRes.body.rounds.find(
      (r) => r.roundId === 'match_test_1' && r.playerId === 'p1'
    )
    assert.ok(p1Round)
    assert.equal(p1Round.betAmount, 100)
    assert.equal(p1Round.payout, 180)
    assert.equal(p1Round.netAmount, 80)
    assert.equal(p1Round.result, 'WIN')
    assert.equal(p1Round.transactionCount, 2)
    assert.deepEqual(
      p1Round.transactions.map((t) => t.tranid),
      ['roomfee_1', 'txn_1']
    )

    const bwRound = roundsRes.body.rounds.find(
      (r) => r.roundId === 'match_test_bet_win' && r.playerId === 'p2'
    )
    assert.ok(bwRound)
    assert.equal(bwRound.betAmount, 25)
    assert.equal(bwRound.payout, 60)
    assert.equal(bwRound.netAmount, 35)
    assert.equal(bwRound.result, 'WIN')
    assert.deepEqual(bwRound.gameTypes.sort(), ['bet', 'win'])
  } finally {
    PlayerSession.findOne = orig.psFindOne
    PlayerSession.find = orig.psFind
    SessionEvent.create = orig.seCreate
    SessionEvent.find = orig.seFind
    DailyStats.updateOne = orig.dsUpdateOne
    DailyPlayerStats.updateOne = orig.dpsUpdateOne
    PlayerStats.updateOne = orig.plUpdateOne

    process.env.BACKEND_API_URL = prevBackendUrl
    process.env.INTERNAL_SERVICE_KEY = prevInternalKey
    await operatorServer.close()
    await backendServer.close()
  }
})

test(
  'real MongoDB session transaction & two-step round integration (requires TEST_MONGO_URI replica set)',
  { skip: !process.env.TEST_MONGO_URI },
  async () => {
    await mongoose.connect(process.env.TEST_MONGO_URI)

    const ledgerSchema = new mongoose.Schema({
      tranid: { type: String, required: true, unique: true },
      roundid: { type: String, required: true },
      type: { type: String, enum: ['BET', 'WIN'], required: true },
      amount: { type: Number, required: true },
    })
    const TestLedger =
      mongoose.models.TestCreditLedger ||
      mongoose.model('TestCreditLedger', ledgerSchema)

    let walletBalance = 34845.6
    const operatorServer = await startJsonServer(async (req, res, body) => {
      const mongoSession = await mongoose.startSession()
      try {
        await mongoSession.withTransaction(async () => {
          const docs = []
          if (Number(body.bet) > 0) {
            docs.push({
              tranid: `${body.tranid}:bet`,
              roundid: body.roundid,
              type: 'BET',
              amount: Number(body.bet),
            })
          }
          if (Number(body.win) > 0) {
            docs.push({
              tranid: `${body.tranid}:win`,
              roundid: body.roundid,
              type: 'WIN',
              amount: Number(body.win),
            })
          }
          if (docs.length > 0) {
            await TestLedger.create(docs, {
              session: mongoSession,
              ordered: true,
            })
          }
          walletBalance =
            Math.round(
              (walletBalance - Number(body.bet || 0) + Number(body.win || 0)) *
                100
            ) / 100
        })
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ status: true, message: walletBalance }))
      } finally {
        await mongoSession.endSession()
      }
    })

    const backendServer = await startJsonServer(async (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          operator: {
            partner_code: 'TEST-OP',
            status: 'active',
            private_api_key: 'test-key',
            allowed_callback_domains: [],
          },
        })
      )
    })

    const prevBackendUrl = process.env.BACKEND_API_URL
    process.env.BACKEND_API_URL = backendServer.url

    let createdSession = null
    try {
      createdSession = await PlayerSession.create({
        operator_id: new mongoose.Types.ObjectId(),
        partner_code: 'TEST-OP',
        user_id: 'mongo-p1',
        username: 'mongo_player',
        currency: 'INR',
        opType: '1050',
        gid: '1001',
        session_token: `tok-${Date.now()}`,
        callback_url: `${operatorServer.url}/callback`,
        status: 'active',
        metadata: { game_code: 'LUDO', game_name: 'Ludo' },
      })

      const res1 = makeRes()
      await creditTransfer(
        {
          headers: {},
          body: {
            token: createdSession.session_token,
            bet: 100,
            win: 0,
            game_type: 'spin',
            ttype: 1,
            roundid: 'match_test_1',
            tranid: 'roomfee_1',
          },
        },
        res1
      )
      assert.equal(res1.statusCode, 200)
      assert.equal(res1.body.status, true)

      const res2 = makeRes()
      await creditTransfer(
        {
          headers: {},
          body: {
            token: createdSession.session_token,
            bet: 100,
            win: 180,
            game_type: 'spin',
            ttype: 1,
            roundid: 'match_test_1',
            tranid: 'txn_1',
          },
        },
        res2
      )
      assert.equal(res2.statusCode, 200)
      assert.equal(res2.body.status, true)
      assert.equal(res2.body.message, 34925.6)

      const roundsRes = makeRes()
      await getAdminRounds(
        { headers: {}, query: { operatorId: 'TEST-OP' } },
        roundsRes
      )
      const round = roundsRes.body.rounds.find(
        (r) => r.roundId === 'match_test_1'
      )
      assert.ok(round)
      assert.equal(round.betAmount, 100)
      assert.equal(round.payout, 180)
      assert.equal(round.netAmount, 80)
      assert.equal(round.result, 'WIN')
      assert.equal(round.transactionCount, 2)
    } finally {
      if (createdSession?._id) {
        await SessionEvent.deleteMany({ session_id: createdSession._id })
        await PlayerSession.deleteOne({ _id: createdSession._id })
      }
      await DailyStats.deleteMany({ partner_code: 'TEST-OP' })
      await DailyPlayerStats.deleteMany({ partner_code: 'TEST-OP' })
      await PlayerStats.deleteMany({ partner_code: 'TEST-OP' })
      await TestLedger.deleteMany({ roundid: 'match_test_1' })
      process.env.BACKEND_API_URL = prevBackendUrl
      await operatorServer.close()
      await backendServer.close()
      await mongoose.disconnect()
    }
  }
)
