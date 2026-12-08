import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  Calendar,
  CreditCard,
  DollarSign,
  Eye,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { getGames, getOperators } from '../api/axios'
import { formatCurrency, getRounds } from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatCard from '../components/StatCard'
import StatusBadge from '../components/StatusBadge'
import {
  DATE_PRESETS,
  formatRangeLabel,
  getPresetDateRange,
  toDatetimeLocalValue,
} from '../utils/datePresets'

const RESULT_OPTIONS = ['', 'WIN', 'LOSS', 'DRAW', 'REFUND', 'FAILED']
const GAME_TYPE_OPTIONS = [
  '',
  'bet',
  'win',
  'spin',
  'freespin',
  'bonus',
  'gamble',
  'gamble_collect',
  'tip',
  'commission',
  'refund',
]

function Rounds() {
  const [searchParams, setSearchParams] = useSearchParams()
  const dialogRef = useRef(null)

  const [rounds, setRounds] = useState([])
  const [summary, setSummary] = useState({
    totalRounds: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    refunds: 0,
    failed: 0,
    totalBet: 0,
    totalPayout: 0,
    net: 0,
  })
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  })
  const [operators, setOperators] = useState([])
  const [games, setGames] = useState([])

  const initialFrom = searchParams.get('from') || ''
  const initialTo = searchParams.get('to') || ''
  const rawPreset = searchParams.get('preset')
  const validPresetIds = DATE_PRESETS.map((p) => p.id)
  const initialPreset = validPresetIds.includes(rawPreset)
    ? rawPreset
    : initialFrom || initialTo
      ? 'custom'
      : 'all'

  const [q, setQ] = useState(searchParams.get('q') || '')
  const [operatorId, setOperatorId] = useState(searchParams.get('operatorId') || '')
  const [gameCode, setGameCode] = useState(searchParams.get('gameCode') || '')
  const [result, setResult] = useState(searchParams.get('result') || '')
  const [gameType, setGameType] = useState(searchParams.get('gameType') || '')
  const [preset, setPreset] = useState(initialPreset)
  const [from, setFrom] = useState(initialFrom)
  const [to, setTo] = useState(initialTo)
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1)
  const [limit, setLimit] = useState(Number(searchParams.get('limit')) || 20)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedRound, setSelectedRound] = useState(null)

  useEffect(() => {
    Promise.all([getOperators(), getGames()])
      .then(([opRes, gameRes]) => {
        setOperators(opRes.data?.operators || [])
        setGames(gameRes.data?.games || [])
      })
      .catch(() => {
        setOperators([])
        setGames([])
      })
  }, [])

  const gameMap = useMemo(() => {
    const map = {}
    for (const g of games) {
      if (g.code) map[g.code.toUpperCase()] = g
      if (g._id) map[g._id] = g
    }
    return map
  }, [games])

  const activeRange = useMemo(() => {
    if (preset === 'custom') {
      return {
        fromDate: from ? new Date(from) : null,
        toDate: to ? new Date(to) : null,
      }
    }
    const { from: start, to: end } = getPresetDateRange(preset)
    return { fromDate: start, toDate: end }
  }, [preset, from, to])

  const fetchRounds = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit }
      if (q.trim()) params.q = q.trim()
      if (operatorId) params.operatorId = operatorId
      if (gameCode) params.gameCode = gameCode
      if (result) params.result = result
      if (gameType) params.gameType = gameType
      if (activeRange.fromDate && !Number.isNaN(activeRange.fromDate.getTime())) {
        params.from = activeRange.fromDate.toISOString()
      }
      if (activeRange.toDate && !Number.isNaN(activeRange.toDate.getTime())) {
        params.to = activeRange.toDate.toISOString()
      }

      const { data } = await getRounds(params)
      setRounds(Array.isArray(data?.rounds) ? data.rounds : [])
      if (data?.summary) setSummary(data.summary)
      if (data?.pagination) setPagination(data.pagination)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load rounds')
      setRounds([])
    } finally {
      setLoading(false)
    }
  }, [q, operatorId, gameCode, result, gameType, activeRange, page, limit])

  useEffect(() => {
    const params = new URLSearchParams()
    if (q.trim()) params.set('q', q.trim())
    if (operatorId) params.set('operatorId', operatorId)
    if (gameCode) params.set('gameCode', gameCode)
    if (result) params.set('result', result)
    if (gameType) params.set('gameType', gameType)
    if (preset !== 'all') params.set('preset', preset)
    if (preset === 'custom') {
      if (from) params.set('from', from)
      if (to) params.set('to', to)
    }
    if (page > 1) params.set('page', String(page))
    if (limit !== 20) params.set('limit', String(limit))
    setSearchParams(params, { replace: true })

    const timer = setTimeout(() => {
      fetchRounds()
    }, 200)
    return () => clearTimeout(timer)
  }, [q, operatorId, gameCode, result, gameType, preset, from, to, page, limit, fetchRounds, setSearchParams])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (selectedRound && !dialog.open) {
      dialog.showModal()
    } else if (!selectedRound && dialog.open) {
      dialog.close()
    }
  }, [selectedRound])

  const handleSelectPreset = (nextPreset) => {
    if (nextPreset === 'custom') {
      if (preset !== 'custom') {
        const current = getPresetDateRange(preset === 'all' ? 'today' : preset)
        setFrom(current.from ? toDatetimeLocalValue(current.from) : '')
        setTo(current.to ? toDatetimeLocalValue(current.to) : '')
      }
      setPreset('custom')
      setPage(1)
      return
    }
    setPreset(nextPreset)
    setFrom('')
    setTo('')
    setPage(1)
  }

  const handleReset = () => {
    setQ('')
    setOperatorId('')
    setGameCode('')
    setResult('')
    setGameType('')
    setPreset('all')
    setFrom('')
    setTo('')
    setPage(1)
  }

  const resolveGameDisplay = (row) => {
    const code = String(row.gameCode || '').toUpperCase()
    const matched = gameMap[code]
    const name = row.gameName || matched?.name
    if (name && row.gameCode && row.gameCode !== '—') {
      return `${name} (${row.gameCode})`
    }
    return name || row.gameCode || '—'
  }

  const columns = useMemo(
    () => [
      {
        key: 'roundId',
        label: 'Round ID',
        render: (row) => (
          <div>
            <p className="font-mono text-xs font-semibold text-slate-900">
              {row.roundId}
            </p>
            <p className="text-[11px] text-slate-400">
              {row.transactionCount} txn{row.transactionCount === 1 ? '' : 's'}
            </p>
          </div>
        ),
      },
      {
        key: 'endedAt',
        label: 'Time',
        render: (row) =>
          row.endedAt ? new Date(row.endedAt).toLocaleString('en-IN') : '—',
      },
      {
        key: 'gameCode',
        label: 'Game',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">{resolveGameDisplay(row)}</p>
            <p className="text-[11px] text-slate-400">
              {row.gameTypes?.join(', ') || 'spin'}
            </p>
          </div>
        ),
      },
      {
        key: 'operatorId',
        label: 'Operator',
        render: (row) => (
          <span className="font-mono text-xs text-slate-700">{row.operatorId}</span>
        ),
      },
      {
        key: 'playerUsername',
        label: 'Player',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">{row.playerUsername}</p>
            <p className="text-xs text-slate-400 font-mono">{row.playerId}</p>
          </div>
        ),
      },
      {
        key: 'betAmount',
        label: 'Bet',
        render: (row) => formatCurrency(row.betAmount, row.currency || 'INR'),
      },
      {
        key: 'payout',
        label: 'Win',
        render: (row) => formatCurrency(row.payout, row.currency || 'INR'),
      },
      {
        key: 'netAmount',
        label: 'Net',
        render: (row) => {
          const val = Number(row.netAmount || 0)
          const cls =
            val > 0
              ? 'text-emerald-600 font-semibold'
              : val < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-600'
          return (
            <span className={cls}>
              {formatCurrency(val, row.currency || 'INR')}
            </span>
          )
        },
      },
      {
        key: 'result',
        label: 'Result',
        render: (row) => <StatusBadge status={row.result} />,
      },
      {
        key: 'actions',
        label: 'Details',
        className: 'text-right',
        render: (row) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setSelectedRound(row)
            }}
            aria-label={`Inspect round ${row.roundId}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Inspect
          </button>
        ),
      },
    ],
    [gameMap]
  )

  const totalPages = Math.max(1, pagination.totalPages || 1)
  const hasFilters = Boolean(
    q.trim() || operatorId || gameCode || result || gameType || preset !== 'all' || from || to
  )

  return (
    <>
      <PageHeader
        title="Rounds"
        description="Search and inspect game rounds, bets, payouts, and per-transaction timelines"
      />

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm mb-5 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setPage(1)
              }}
              placeholder="Search by Round ID, Transaction ID, Player username/ID, or Session ID..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-4 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600"
            >
              <X className="w-4 h-4" />
              Reset
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Date range presets">
            {DATE_PRESETS.map((item) => {
              const active = preset === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectPreset(item.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
            <span>{formatRangeLabel(activeRange.fromDate, activeRange.toDate)}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <select
            value={gameCode}
            onChange={(e) => {
              setGameCode(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by game"
            className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
          >
            <option value="">All games</option>
            {games.map((g) => (
              <option key={g._id} value={g.code}>
                {g.name} ({g.code})
              </option>
            ))}
          </select>

          <select
            value={operatorId}
            onChange={(e) => {
              setOperatorId(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by operator"
            className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
          >
            <option value="">All operators</option>
            {operators.map((op) => {
              const code = op.partner_code || op.operatorId
              const label = op.operator_name || op.name
              return (
                <option key={op._id} value={code}>
                  {code} — {label}
                </option>
              )
            })}
          </select>

          <select
            value={result}
            onChange={(e) => {
              setResult(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by result"
            className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
          >
            {RESULT_OPTIONS.map((r) => (
              <option key={r || 'all'} value={r}>
                {r || 'All results'}
              </option>
            ))}
          </select>

          <select
            value={gameType}
            onChange={(e) => {
              setGameType(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by game type"
            className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
          >
            {GAME_TYPE_OPTIONS.map((gt) => (
              <option key={gt || 'all'} value={gt}>
                {gt ? gt : 'All game types'}
              </option>
            ))}
          </select>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="rounds-from" className="block text-xs font-medium text-slate-500 mb-1">
                From
              </label>
              <input
                id="rounds-from"
                type="datetime-local"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value)
                  setPage(1)
                }}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>

            <div>
              <label htmlFor="rounds-to" className="block text-xs font-medium text-slate-500 mb-1">
                To
              </label>
              <input
                id="rounds-to"
                type="datetime-local"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value)
                  setPage(1)
                }}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard
          title="Matching Rounds"
          value={(summary.totalRounds ?? 0).toLocaleString('en-IN')}
          icon={RotateCcw}
          color="#6366f1"
        />
        <StatCard
          title="Total Bet"
          value={formatCurrency(summary.totalBet ?? 0)}
          icon={CreditCard}
          color="#4f46e5"
        />
        <StatCard
          title="Total Win"
          value={formatCurrency(summary.totalPayout ?? 0)}
          icon={ArrowUpRight}
          color="#059669"
        />
        <StatCard
          title="Player Net (Win − Bet)"
          value={formatCurrency(summary.net ?? 0)}
          tone={
            (summary.net ?? 0) > 0
              ? 'win'
              : (summary.net ?? 0) < 0
                ? 'loss'
                : 'default'
          }
          icon={DollarSign}
          color={(summary.net ?? 0) >= 0 ? '#059669' : '#dc2626'}
        />
      </div>

      {error && (
        <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={rounds}
            onRowClick={(row) => setSelectedRound(row)}
            emptyMessage="No game rounds match your search filters."
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mt-4 text-sm text-slate-600">
            <span>
              {pagination.total} round{pagination.total === 1 ? '' : 's'} found
              {' '}
              (Wins: {summary.wins}, Losses: {summary.losses}
              {summary.refunds > 0 ? `, Refunds: ${summary.refunds}` : ''}
              {summary.failed > 0 ? `, Failed: ${summary.failed}` : ''})
            </span>

            <div className="flex items-center gap-2">
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value))
                  setPage(1)
                }}
                aria-label="Rows per page"
                className="bg-white border border-slate-200 rounded-lg py-1.5 px-2.5 text-xs text-slate-700"
              >
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
              </select>

              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {/* Native <dialog> Round Inspector Modal */}
      <dialog
        ref={dialogRef}
        aria-labelledby="round-dialog-title"
        onClose={() => setSelectedRound(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setSelectedRound(null)
          }
        }}
        className="m-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-black/50"
      >
        {selectedRound && (
          <div className="p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2
                    id="round-dialog-title"
                    className="text-lg font-bold text-slate-900 font-mono"
                  >
                    Round {selectedRound.roundId}
                  </h2>
                  <StatusBadge status={selectedRound.result} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {resolveGameDisplay(selectedRound)} • {selectedRound.operatorId} • Player:{' '}
                  <span className="font-medium text-slate-700">
                    {selectedRound.playerUsername}
                  </span>{' '}
                  (<span className="font-mono">{selectedRound.playerId}</span>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRound(null)}
                aria-label="Close round details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 uppercase">Bet</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">
                  {formatCurrency(selectedRound.betAmount, selectedRound.currency)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 uppercase">Win</p>
                <p className="text-base font-bold text-emerald-600 mt-0.5">
                  {formatCurrency(selectedRound.payout, selectedRound.currency)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 uppercase">Net</p>
                <p
                  className={`text-base font-bold mt-0.5 ${
                    selectedRound.netAmount > 0
                      ? 'text-emerald-600'
                      : selectedRound.netAmount < 0
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}
                >
                  {formatCurrency(selectedRound.netAmount, selectedRound.currency)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 uppercase">End Balance</p>
                <p className="text-base font-bold text-slate-900 mt-0.5">
                  {selectedRound.latestBalance !== null
                    ? formatCurrency(selectedRound.latestBalance, selectedRound.currency)
                    : '—'}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Transactions in this round ({selectedRound.transactions?.length || 0})
                </h3>
                <Link
                  to={`/sessions/${selectedRound.sessionId}`}
                  onClick={() => setSelectedRound(null)}
                  className="text-xs font-medium text-indigo-600 hover:underline font-mono"
                >
                  Open Session {selectedRound.sessionId.slice(-8)} →
                </Link>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Time</th>
                      <th className="px-3 py-2 font-semibold">Transaction ID</th>
                      <th className="px-3 py-2 font-semibold">Type</th>
                      <th className="px-3 py-2 font-semibold">Bet</th>
                      <th className="px-3 py-2 font-semibold">Win</th>
                      <th className="px-3 py-2 font-semibold">Balance</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedRound.transactions || []).map((tx) => (
                      <tr key={tx._id}>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                          {tx.createdAt
                            ? new Date(tx.createdAt).toLocaleString('en-IN')
                            : '—'}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-800">{tx.tranid}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                            {tx.gameType} (t{tx.ttype})
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {formatCurrency(tx.bet, selectedRound.currency)}
                        </td>
                        <td className="px-3 py-2">
                          {formatCurrency(tx.win, selectedRound.currency)}
                        </td>
                        <td className="px-3 py-2">
                          {tx.balance !== null
                            ? formatCurrency(tx.balance, selectedRound.currency)
                            : '—'}
                        </td>
                        <td className="px-3 py-2">
                          {tx.status ? (
                            <StatusBadge status="Success" />
                          ) : (
                            <span className="text-red-600 font-medium" title={tx.error || ''}>
                              Failed{tx.error ? `: ${tx.error}` : ''}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}

export default Rounds
