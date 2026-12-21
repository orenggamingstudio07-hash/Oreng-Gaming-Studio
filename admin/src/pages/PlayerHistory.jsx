import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Calendar,
  CreditCard,
  DollarSign,
  Download,
  Eye,
  Gamepad2,
  History,
  Radio,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react'
import { getOperators, getPlayerHistory, getPlayers } from '../api/axios'
import { formatCurrency } from '../api/sessions'
import DataTable from '../components/DataTable'
import EmptyState from '../components/EmptyState'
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

const escapeCsvCell = (value) => {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function PlayerBetsVsWinChart({ data, currency = 'INR' }) {
  if (!data?.length) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 mb-3">
          Daily Bets vs Winning
        </h3>
        <EmptyState message="No daily betting activity for this period" />
      </div>
    )
  }

  const bets = data.map((d) => Number(d.totalBet || 0))
  const wins = data.map((d) => Number(d.totalPayout || 0))
  const maxVal = Math.max(1, ...bets, ...wins)
  const width = 600
  const height = 210
  const padding = 22

  const mapPoints = (series) =>
    series.map((val, i) => {
      const x =
        series.length === 1
          ? width / 2
          : padding + (i / (series.length - 1)) * (width - padding * 2)
      const y = height - padding - (val / maxVal) * (height - padding * 2)
      return { x, y, val, item: data[i] }
    })

  const betPts = mapPoints(bets)
  const winPts = mapPoints(wins)

  const buildPath = (pts) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')

  const step = Math.max(1, Math.ceil(data.length / 7))
  const visibleLabels = data.filter(
    (_, idx) => idx === 0 || idx === data.length - 1 || idx % step === 0
  )

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Daily Bets vs Winning
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.length} active day{data.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
            Bets
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Winning
          </span>
        </div>
      </div>

      <svg
        role="img"
        aria-label="Daily bets versus winning trend chart"
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
          const y = height - padding - pct * (height - padding * 2)
          return (
            <line
              key={pct}
              x1={padding}
              y1={y}
              x2={width - padding}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          )
        })}

        {betPts.length > 1 && (
          <path
            d={buildPath(betPts)}
            fill="none"
            stroke="#4f46e5"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {winPts.length > 1 && (
          <path
            d={buildPath(winPts)}
            fill="none"
            stroke="#10b981"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {betPts.map((p, i) => (
          <circle
            key={`bet-${p.item.date || i}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#4f46e5"
            stroke="#fff"
            strokeWidth="1.5"
          >
            <title>
              {`${p.item.label || p.item.date} — Bet: ${formatCurrency(p.val, currency)} | Win: ${formatCurrency(p.item.totalPayout, currency)}`}
            </title>
          </circle>
        ))}

        {winPts.map((p, i) => (
          <circle
            key={`win-${p.item.date || i}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#10b981"
            stroke="#fff"
            strokeWidth="1.5"
          >
            <title>
              {`${p.item.label || p.item.date} — Winning: ${formatCurrency(p.val, currency)} (${p.item.wins}W / ${p.item.losses}L)`}
            </title>
          </circle>
        ))}
      </svg>

      <div className="flex justify-between mt-2 px-1">
        {data.length === 1 ? (
          <span className="mx-auto text-xs text-slate-600 font-medium">
            {data[0].label || data[0].date}: Bet {formatCurrency(data[0].totalBet, currency)} · Win{' '}
            {formatCurrency(data[0].totalPayout, currency)}
          </span>
        ) : (
          visibleLabels.map((d) => (
            <span key={d.date} className="text-xs text-slate-500">
              {d.label || d.date}
            </span>
          ))
        )}
      </div>
    </div>
  )
}

function PlayerHistory() {
  const { playerKey: pathPlayerKey } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const roundDialogRef = useRef(null)

  const activePlayerKey = pathPlayerKey || searchParams.get('playerKey') || ''
  const selectedOperatorParam = searchParams.get('operatorId') || ''
  const selectedGameParam = searchParams.get('gameCode') || ''
  const selectedResultParam = searchParams.get('result') || ''

  const rawPreset = searchParams.get('preset')
  const validPresetIds = DATE_PRESETS.map((p) => p.id)
  const initialFrom = searchParams.get('from') || ''
  const initialTo = searchParams.get('to') || ''
  const preset = validPresetIds.includes(rawPreset)
    ? rawPreset
    : initialFrom || initialTo
      ? 'custom'
      : 'all'

  const [fromInput, setFromInput] = useState(initialFrom)
  const [toInput, setToInput] = useState(initialTo)
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1)
  const [limit, setLimit] = useState(Number(searchParams.get('limit')) || 20)

  // Directory state (used when browsing/picking a player)
  const [operators, setOperators] = useState([])
  const [directoryPlayers, setDirectoryPlayers] = useState([])
  const [directorySearch, setDirectorySearch] = useState('')
  const [directoryOperator, setDirectoryOperator] = useState(selectedOperatorParam)
  const [directoryLoading, setDirectoryLoading] = useState(true)
  const [directoryError, setDirectoryError] = useState('')

  // Selected player history state
  const [historyData, setHistoryData] = useState(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [selectedRound, setSelectedRound] = useState(null)

  useEffect(() => {
    let active = true
    getOperators()
      .then(({ data }) => {
        if (active) setOperators(data.operators || [])
      })
      .catch(() => {
        if (active) setOperators([])
      })
    return () => {
      active = false
    }
  }, [])

  // Load player directory for quick picker & overview table
  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      try {
        const params = {}
        if (directoryOperator) params.operatorId = directoryOperator
        if (directorySearch.trim()) params.search = directorySearch.trim()
        const { data } = await getPlayers(params)
        if (!active) return
        setDirectoryPlayers(data.players || [])
        setDirectoryError('')
      } catch (err) {
        if (!active) return
        setDirectoryError(err.response?.data?.message || 'Failed to load players list')
      } finally {
        if (active) setDirectoryLoading(false)
      }
    }, 200)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [directoryOperator, directorySearch])

  const activeRange = useMemo(() => {
    if (preset === 'custom') {
      return {
        fromDate: fromInput ? new Date(fromInput) : null,
        toDate: toInput ? new Date(toInput) : null,
      }
    }
    const { from: start, to: end } = getPresetDateRange(preset)
    return { fromDate: start, toDate: end }
  }, [preset, fromInput, toInput])

  // Load player bets & winning history (gamewise & overall) whenever active player or filters change
  useEffect(() => {
    if (!activePlayerKey) return

    let active = true
    async function loadHistory() {
      setHistoryLoading(true)
      setHistoryError('')
      try {
        const params = {
          playerKey: activePlayerKey,
          page,
          limit,
        }
        if (selectedOperatorParam) params.operatorId = selectedOperatorParam
        if (selectedGameParam) params.gameCode = selectedGameParam
        if (selectedResultParam) params.result = selectedResultParam
        if (activeRange.fromDate && !Number.isNaN(activeRange.fromDate.getTime())) {
          params.from = activeRange.fromDate.toISOString()
        }
        if (activeRange.toDate && !Number.isNaN(activeRange.toDate.getTime())) {
          params.to = activeRange.toDate.toISOString()
        }

        const { data } = await getPlayerHistory(params)
        if (!active) return
        setHistoryData(data)
      } catch (err) {
        if (!active) return
        setHistoryError(
          err.response?.data?.message || 'Failed to load player betting history'
        )
        setHistoryData(null)
      } finally {
        if (active) setHistoryLoading(false)
      }
    }

    loadHistory()
    return () => {
      active = false
    }
  }, [
    activePlayerKey,
    selectedOperatorParam,
    selectedGameParam,
    selectedResultParam,
    activeRange,
    page,
    limit,
  ])

  useEffect(() => {
    const dialog = roundDialogRef.current
    if (!dialog) return
    if (selectedRound && !dialog.open) {
      dialog.showModal()
    } else if (!selectedRound && dialog.open) {
      dialog.close()
    }
  }, [selectedRound])

  const selectPlayer = (playerRow) => {
    const key = playerRow.playerKey || playerRow.id
    const nextParams = new URLSearchParams()
    nextParams.set('playerKey', key)
    if (playerRow.operator) nextParams.set('operatorId', playerRow.operator)
    setPage(1)
    navigate(`/player-history?${nextParams.toString()}`)
  }

  const updateQueryParam = (updates) => {
    setPage(1)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        Object.entries(updates).forEach(([k, v]) => {
          if (v === undefined || v === null || v === '') {
            next.delete(k)
          } else {
            next.set(k, String(v))
          }
        })
        next.delete('page')
        return next
      },
      { replace: true }
    )
  }

  const handleSelectPreset = (nextPreset) => {
    if (nextPreset === 'custom') {
      const current = getPresetDateRange(preset === 'all' ? 'today' : preset)
      const nextFrom = fromInput || (current.from ? toDatetimeLocalValue(current.from) : '')
      const nextTo = toInput || (current.to ? toDatetimeLocalValue(current.to) : '')
      setFromInput(nextFrom)
      setToInput(nextTo)
      updateQueryParam({ preset: 'custom', from: nextFrom, to: nextTo })
      return
    }
    setFromInput('')
    setToInput('')
    updateQueryParam({
      preset: nextPreset === 'all' ? '' : nextPreset,
      from: '',
      to: '',
    })
  }

  const handleResetHistoryFilters = () => {
    setFromInput('')
    setToInput('')
    setPage(1)
    setLimit(20)
    const next = new URLSearchParams()
    if (!pathPlayerKey && activePlayerKey) next.set('playerKey', activePlayerKey)
    if (selectedOperatorParam) next.set('operatorId', selectedOperatorParam)
    setSearchParams(next, { replace: true })
  }

  const handleExportGamewiseCsv = () => {
    if (!historyData?.byGame?.length) return
    const p = historyData.player || {}
    const headers = [
      'Player Username',
      'Player ID',
      'Operator',
      'Game Name',
      'Game Code',
      'Sessions',
      'Rounds',
      'Wins',
      'Losses',
      'Draws',
      'Refunds',
      'Gross Bet',
      'Refund Amount',
      'Total Bet',
      'Total Winning',
      'Player Net P/L',
      'Win Rate %',
      'Payout Ratio %',
    ]

    const rows = historyData.byGame.map((g) => [
      p.username || '',
      p.playerKey || p.id || '',
      p.operator || '',
      g.gameName || g.gameCode,
      g.gameCode,
      g.totalSessions,
      g.totalRounds,
      g.wins,
      g.losses,
      g.draws,
      g.refundCount,
      g.grossBet,
      g.refundAmount,
      g.totalBet,
      g.totalPayout,
      g.netProfit,
      g.winRate,
      g.payoutRatio,
    ])

    const csv = [headers, ...rows]
      .map((line) => line.map(escapeCsvCell).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `player-history-${p.username || p.playerKey || 'player'}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const directoryColumns = [
    {
      key: 'name',
      label: 'Player',
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-semibold shrink-0">
            {row.name?.charAt(0)?.toUpperCase() || '?'}
          </div>
          <div>
            <p className="font-medium text-slate-900">{row.name}</p>
            <p className="text-xs text-slate-400 font-mono">{row.playerKey || row.id}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'operator',
      label: 'Operator',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.operatorName || row.operator}</p>
          {row.operatorName && row.operatorName !== row.operator && (
            <p className="text-xs text-slate-400 font-mono">{row.operator}</p>
          )}
        </div>
      ),
    },
    {
      key: 'totalBet',
      label: 'Overall Bet',
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {formatCurrency(row.totalBet ?? 0, row.currency || 'INR')}
        </span>
      ),
    },
    {
      key: 'totalPayout',
      label: 'Overall Winning',
      render: (row) => (
        <span className="font-semibold text-emerald-700 tabular-nums">
          {formatCurrency(row.totalPayout ?? 0, row.currency || 'INR')}
        </span>
      ),
    },
    {
      key: 'netProfit',
      label: 'Player Net P/L',
      render: (row) => {
        const net = Number(
          row.netProfit ?? Number(row.totalPayout || 0) - Number(row.totalBet || 0)
        )
        return (
          <span
            className={`font-semibold tabular-nums ${
              net > 0 ? 'text-emerald-600' : net < 0 ? 'text-red-600' : 'text-slate-600'
            }`}
          >
            {net > 0 ? '+' : ''}
            {formatCurrency(net, row.currency || 'INR')}
          </span>
        )
      },
    },
    {
      key: 'totalRounds',
      label: 'Rounds / Sessions',
      render: (row) => (
        <span className="text-slate-700 tabular-nums">
          {row.totalRounds ?? 0} / {row.totalSessions ?? 0}
        </span>
      ),
    },
    { key: 'game', label: 'Last Game' },
    {
      key: 'actions',
      label: 'History',
      className: 'text-right',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            selectPlayer(row)
          }}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          View History
        </button>
      ),
    },
  ]

  const player = historyData?.player
  const overall = historyData?.overall || {}
  const byGame = useMemo(() => historyData?.byGame || [], [historyData])
  const byDay = historyData?.byDay || []
  const rounds = historyData?.rounds || []
  const pagination = historyData?.pagination || {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  }
  const currency = player?.currency || 'INR'

  const maxGameBet = useMemo(
    () => Math.max(1, ...byGame.map((g) => Math.max(Number(g.totalBet || 0), Number(g.totalPayout || 0)))),
    [byGame]
  )

  const roundColumns = [
    {
      key: 'roundId',
      label: 'Round ID',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.roundId}</p>
          <p className="text-[11px] text-slate-400">
            {row.transactionCount} txn{row.transactionCount === 1 ? '' : 's'}
          </p>
        </div>
      ),
    },
    {
      key: 'gameName',
      label: 'Game',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.gameName || row.gameCode}</p>
          <p className="text-xs text-slate-400 font-mono">{row.gameCode}</p>
        </div>
      ),
    },
    {
      key: 'gameTypes',
      label: 'Types',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {(row.gameTypes || []).map((t) => (
            <span
              key={t}
              className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium uppercase"
            >
              {t}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'betAmount',
      label: 'Bet',
      render: (row) => (
        <span className="font-medium text-slate-900 tabular-nums">
          {formatCurrency(row.betAmount, row.currency || currency)}
        </span>
      ),
    },
    {
      key: 'payout',
      label: 'Winning',
      render: (row) => (
        <span className="font-medium text-emerald-700 tabular-nums">
          {formatCurrency(row.payout, row.currency || currency)}
        </span>
      ),
    },
    {
      key: 'netAmount',
      label: 'Net',
      render: (row) => {
        const net = Number(row.netAmount || 0)
        return (
          <span
            className={`font-semibold tabular-nums ${
              net > 0 ? 'text-emerald-600' : net < 0 ? 'text-red-600' : 'text-slate-600'
            }`}
          >
            {net > 0 ? '+' : ''}
            {formatCurrency(net, row.currency || currency)}
          </span>
        )
      },
    },
    {
      key: 'latestBalance',
      label: 'Balance After',
      render: (row) =>
        row.latestBalance !== null && row.latestBalance !== undefined ? (
          <span className="text-xs font-mono text-slate-700 tabular-nums">
            {formatCurrency(row.latestBalance, row.currency || currency)}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'result',
      label: 'Result',
      render: (row) => <StatusBadge status={row.result} />,
    },
    {
      key: 'endedAt',
      label: 'Time',
      render: (row) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {formatDateTime(row.endedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Details',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setSelectedRound(row)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Txns
          </button>
          <Link
            to={`/sessions/${row.sessionId}`}
            title="Open session details"
            className="text-slate-400 hover:text-indigo-600"
          >
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      ),
    },
  ]

  // Directory / Player Selection View when no player is active
  if (!activePlayerKey) {
    return (
      <>
        <PageHeader
          title="Player History Dashboard"
          description="Select a player to view overall and gamewise bets, winnings, win rate, daily trend, and round history"
          action={
            <Link
              to="/players"
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              All Players
            </Link>
          }
        />

        <search className="block mb-5 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <form
            onSubmit={(e) => {
              if (e.nativeEvent?.isComposing) return
              e.preventDefault()
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <div className="lg:col-span-6">
              <label
                htmlFor="history-player-search"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Search player by username or ID
              </label>
              <div className="relative">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="history-player-search"
                  name="q"
                  type="search"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Enter player username or user ID..."
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl pl-9 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-indigo-600 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                />
                {directorySearch && (
                  <button
                    type="button"
                    onClick={() => setDirectorySearch('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-4">
              <label
                htmlFor="history-operator-filter"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Operator
              </label>
              <select
                id="history-operator-filter"
                name="operatorId"
                value={directoryOperator}
                onChange={(e) => setDirectoryOperator(e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-600"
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
            </div>

            <div className="lg:col-span-2 flex items-center justify-end text-xs text-slate-500 h-[42px]">
              {directoryPlayers.length} player{directoryPlayers.length === 1 ? '' : 's'}
            </div>
          </form>
        </search>

        {directoryError && (
          <div
            role="alert"
            className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm"
          >
            {directoryError}
          </div>
        )}

        {directoryLoading ? (
          <LoadingSpinner />
        ) : (
          <DataTable
            columns={directoryColumns}
            data={directoryPlayers}
            emptyMessage="No players found matching your search."
            onRowClick={selectPlayer}
          />
        )}
      </>
    )
  }

  return (
    <>
      {/* Top Breadcrumb & Player Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/players"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            All Players
          </Link>
          <span className="text-slate-300">/</span>
          <button
            type="button"
            onClick={() => navigate('/player-history')}
            className="text-sm font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
          >
            Switch Player
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {directoryPlayers.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="quick-player-switch" className="sr-only">
                Switch Player
              </label>
              <select
                id="quick-player-switch"
                value={`${activePlayerKey}::${selectedOperatorParam || player?.operator || ''}`}
                onChange={(e) => {
                  const [nextKey, nextOp] = e.target.value.split('::')
                  if (!nextKey) return
                  const params = new URLSearchParams()
                  params.set('playerKey', nextKey)
                  if (nextOp) params.set('operatorId', nextOp)
                  setPage(1)
                  navigate(`/player-history?${params.toString()}`)
                }}
                className="min-h-[38px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-slate-700 max-w-[260px]"
              >
                {directoryPlayers.map((p) => {
                  const k = p.playerKey || p.id
                  return (
                    <option key={`${p.operator}-${k}`} value={`${k}::${p.operator}`}>
                      {p.name} ({p.operator})
                    </option>
                  )
                })}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportGamewiseCsv}
            disabled={!byGame.length}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs sm:text-sm font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {historyError && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm"
        >
          {historyError}
        </div>
      )}

      {historyLoading && !historyData ? (
        <LoadingSpinner />
      ) : historyData ? (
        <>
          {/* Player Identity & Balance Banner */}
          <section
            aria-labelledby="player-profile-heading"
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs mb-6"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-xl font-bold shrink-0 shadow-xs">
                  {player?.username?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1
                      id="player-profile-heading"
                      className="text-xl sm:text-2xl font-bold text-slate-900"
                    >
                      {player?.username || activePlayerKey}
                    </h1>
                    <StatusBadge status={player?.status || 'inactive'} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>
                      Player ID:{' '}
                      <code className="font-mono text-slate-700">
                        {player?.userId || player?.playerKey}
                      </code>
                    </span>
                    <span>
                      Operator:{' '}
                      <strong className="text-slate-700">
                        {player?.operatorName} ({player?.operator})
                      </strong>
                    </span>
                    <span>
                      Currency: <strong className="text-slate-700">{currency}</strong>
                    </span>
                    <span>Joined: {formatDateTime(player?.joinedAt)}</span>
                    <span>Last Active: {formatDateTime(player?.lastActiveAt)}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                    Last Known Balance
                  </p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums">
                    {player?.hasBalance
                      ? formatCurrency(player.balance, currency)
                      : '—'}
                  </p>
                </div>

                {player?.lastSessionId && (
                  <Link
                    to={`/sessions/${player.lastSessionId}`}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs sm:text-sm font-medium transition-colors"
                  >
                    <Radio className="w-4 h-4" aria-hidden="true" />
                    Latest Session
                  </Link>
                )}
              </div>
            </div>
          </section>

          {/* Date Range & Operator/Game Filters */}
          <section
            aria-label="History filters"
            className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs mb-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Date range presets"
              >
                {DATE_PRESETS.map((item) => {
                  const active = preset === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectPreset(item.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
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

              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
                  <span>{formatRangeLabel(activeRange.fromDate, activeRange.toDate)}</span>
                </div>

                {(preset !== 'all' || selectedGameParam || selectedResultParam) && (
                  <button
                    type="button"
                    onClick={handleResetHistoryFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {preset === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label
                    htmlFor="ph-from-date"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    From
                  </label>
                  <input
                    id="ph-from-date"
                    type="datetime-local"
                    value={fromInput}
                    onChange={(e) => {
                      const val = e.target.value
                      setFromInput(val)
                      updateQueryParam({ preset: 'custom', from: val })
                    }}
                    className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-sm text-slate-800"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ph-to-date"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    To
                  </label>
                  <input
                    id="ph-to-date"
                    type="datetime-local"
                    value={toInput}
                    onChange={(e) => {
                      const val = e.target.value
                      setToInput(val)
                      updateQueryParam({ preset: 'custom', to: val })
                    }}
                    className="w-full min-h-[38px] bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-sm text-slate-800"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Overall Bets & Winnings Summary Strip */}
          <section aria-labelledby="overall-summary-heading" className="mb-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2
                id="overall-summary-heading"
                className="text-base font-semibold text-slate-900"
              >
                Overall Bets &amp; Winnings Summary
              </h2>
              <span className="text-xs text-slate-500">
                {overall.gamesPlayed ?? byGame.length} game
                {(overall.gamesPlayed ?? byGame.length) === 1 ? '' : 's'} ·{' '}
                {overall.totalSessions ?? 0} sessions
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              <StatCard
                label="Overall Bets"
                value={formatCurrency(overall.totalBet ?? 0, currency)}
                icon={CreditCard}
                color="#4f46e5"
                showGraph={false}
              />
              <StatCard
                label="Overall Winning"
                value={formatCurrency(overall.totalPayout ?? 0, currency)}
                icon={Award}
                color="#10b981"
                tone="win"
                showGraph={false}
              />
              <StatCard
                label="Player Net P/L"
                value={`${Number(overall.netProfit || 0) > 0 ? '+' : ''}${formatCurrency(
                  overall.netProfit ?? 0,
                  currency
                )}`}
                icon={TrendingUp}
                color={Number(overall.netProfit || 0) >= 0 ? '#10b981' : '#ef4444'}
                tone={Number(overall.netProfit || 0) >= 0 ? 'win' : 'loss'}
                showGraph={false}
              />
              <StatCard
                label="Total Rounds"
                value={`${overall.totalRounds ?? 0} (${overall.wins ?? 0}W / ${overall.losses ?? 0}L)`}
                icon={History}
                color="#0284c7"
                showGraph={false}
              />
              <StatCard
                label="Win Rate / Payout %"
                value={`${overall.winRate ?? 0}% / ${overall.payoutRatio ?? 0}%`}
                icon={DollarSign}
                color="#d97706"
                showGraph={false}
              />
              <StatCard
                label="Operator GGR"
                value={formatCurrency(overall.operatorGgr ?? 0, currency)}
                icon={Gamepad2}
                color="#7c3aed"
                tone={Number(overall.operatorGgr || 0) >= 0 ? 'win' : 'loss'}
                showGraph={false}
              />
            </div>
          </section>

          {/* Daily Trend & Visual Game Share Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
            <div className="lg:col-span-7">
              <PlayerBetsVsWinChart data={byDay} currency={currency} />
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Top Games Comparison
                </h3>
                <span className="text-xs text-slate-500">Bets vs Winning</span>
              </div>

              {!byGame.length ? (
                <EmptyState message="No gamewise activity recorded yet" />
              ) : (
                <div className="space-y-4 overflow-y-auto max-h-64 pr-1">
                  {byGame.slice(0, 6).map((g) => {
                    const betWidth = Math.max(
                      4,
                      Math.round((Number(g.totalBet || 0) / maxGameBet) * 100)
                    )
                    const winWidth = Math.max(
                      Number(g.totalPayout || 0) > 0 ? 4 : 0,
                      Math.round((Number(g.totalPayout || 0) / maxGameBet) * 100)
                    )
                    return (
                      <div key={g.gameCode} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 truncate">
                            {g.gameName} ({g.gameCode})
                          </span>
                          <span className="text-slate-500 tabular-nums shrink-0 ml-2">
                            {g.totalRounds} rnds · {g.betSharePct}% share
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="w-8 text-slate-500 shrink-0">Bet</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-600 rounded-full"
                                style={{ width: `${betWidth}%` }}
                              />
                            </div>
                            <span className="w-24 text-right font-medium text-slate-800 tabular-nums">
                              {formatCurrency(g.totalBet, currency)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="w-8 text-slate-500 shrink-0">Win</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full"
                                style={{ width: `${winWidth}%` }}
                              />
                            </div>
                            <span className="w-24 text-right font-medium text-emerald-700 tabular-nums">
                              {formatCurrency(g.totalPayout, currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Gamewise Bets & Winnings Breakdown Table */}
          <section
            aria-labelledby="gamewise-breakdown-heading"
            className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-6"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="gamewise-breakdown-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Gamewise Bets &amp; Winnings Breakdown
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any game row to filter the round-by-round history below
                </p>
              </div>
              {selectedGameParam && (
                <button
                  type="button"
                  onClick={() => updateQueryParam({ gameCode: '' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-medium hover:bg-indigo-100 cursor-pointer"
                >
                  Filtered: {selectedGameParam}
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {!byGame.length ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No gamewise betting totals recorded in this period.
              </div>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="gamewise-breakdown-heading"
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <table className="w-full text-sm border-collapse">
                  <caption className="sr-only">
                    Gamewise bets, winnings, rounds, and net profit or loss for{' '}
                    {player?.username || activePlayerKey}
                  </caption>
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">
                      <th scope="col" className="px-4 py-3">Game</th>
                      <th scope="col" className="px-4 py-3 text-right">Sessions</th>
                      <th scope="col" className="px-4 py-3 text-right">Rounds</th>
                      <th scope="col" className="px-4 py-3 text-right">W / L / D</th>
                      <th scope="col" className="px-4 py-3 text-right">Total Bet</th>
                      <th scope="col" className="px-4 py-3 text-right">Total Winning</th>
                      <th scope="col" className="px-4 py-3 text-right">Player Net P/L</th>
                      <th scope="col" className="px-4 py-3 text-right">Win %</th>
                      <th scope="col" className="px-4 py-3 text-right">Payout %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byGame.map((g) => {
                      const isSelected = selectedGameParam === g.gameCode
                      const net = Number(g.netProfit || 0)
                      return (
                        <tr
                          key={g.gameCode}
                          onClick={() =>
                            updateQueryParam({
                              gameCode: isSelected ? '' : g.gameCode,
                            })
                          }
                          className={`border-b border-slate-100 cursor-pointer transition-colors ${
                            isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <th scope="row" className="px-4 py-3 text-left font-normal">
                            <div className="flex items-center gap-2.5">
                              {g.thumbnail ? (
                                <img
                                  src={g.thumbnail}
                                  alt=""
                                  className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                                  <Gamepad2 className="w-4 h-4" aria-hidden="true" />
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-slate-900">{g.gameName}</p>
                                <p className="text-xs text-slate-400 font-mono">{g.gameCode}</p>
                              </div>
                            </div>
                          </th>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {g.totalSessions}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-900">
                            {g.totalRounds}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-xs whitespace-nowrap">
                            <span className="text-emerald-700 font-semibold">{g.wins}W</span>
                            {' / '}
                            <span className="text-red-600 font-semibold">{g.losses}L</span>
                            {' / '}
                            <span className="text-slate-600">{g.draws}D</span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                            {formatCurrency(g.totalBet, currency)}
                            {g.refundAmount > 0 && (
                              <p className="text-[11px] font-normal text-amber-600">
                                Refund: {formatCurrency(g.refundAmount, currency)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700">
                            {formatCurrency(g.totalPayout, currency)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right tabular-nums font-semibold ${
                              net > 0
                                ? 'text-emerald-600'
                                : net < 0
                                  ? 'text-red-600'
                                  : 'text-slate-600'
                            }`}
                          >
                            {net > 0 ? '+' : ''}
                            {formatCurrency(net, currency)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {g.winRate}%
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                            {g.payoutRatio}%
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200 font-semibold text-slate-900">
                      <th scope="row" className="px-4 py-3 text-left">
                        Overall Total ({byGame.length} game{byGame.length === 1 ? '' : 's'})
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {overall.totalSessions ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {overall.totalRounds ?? 0}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs whitespace-nowrap">
                        <span className="text-emerald-700">{overall.wins ?? 0}W</span>
                        {' / '}
                        <span className="text-red-600">{overall.losses ?? 0}L</span>
                        {' / '}
                        <span className="text-slate-600">{overall.draws ?? 0}D</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(overall.totalBet ?? 0, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-700">
                        {formatCurrency(overall.totalPayout ?? 0, currency)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums ${
                          Number(overall.netProfit || 0) > 0
                            ? 'text-emerald-600'
                            : Number(overall.netProfit || 0) < 0
                              ? 'text-red-600'
                              : 'text-slate-700'
                        }`}
                      >
                        {Number(overall.netProfit || 0) > 0 ? '+' : ''}
                        {formatCurrency(overall.netProfit ?? 0, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {overall.winRate ?? 0}%
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {overall.payoutRatio ?? 0}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* Individual Round-by-Round Bets & Winnings */}
          <section aria-labelledby="round-history-heading">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h2
                  id="round-history-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Recent Round-by-Round Bets &amp; Winnings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Showing retained 7-day round transactions ({pagination.total} total)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="ph-game-filter" className="sr-only">
                  Filter rounds by game
                </label>
                <select
                  id="ph-game-filter"
                  value={selectedGameParam}
                  onChange={(e) => updateQueryParam({ gameCode: e.target.value })}
                  className="min-h-[36px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-slate-700"
                >
                  <option value="">All games</option>
                  {byGame.map((g) => (
                    <option key={g.gameCode} value={g.gameCode}>
                      {g.gameName} ({g.gameCode})
                    </option>
                  ))}
                </select>

                <label htmlFor="ph-result-filter" className="sr-only">
                  Filter rounds by result
                </label>
                <select
                  id="ph-result-filter"
                  value={selectedResultParam}
                  onChange={(e) => updateQueryParam({ result: e.target.value })}
                  className="min-h-[36px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-slate-700"
                >
                  {RESULT_OPTIONS.map((resOpt) => (
                    <option key={resOpt || 'ALL'} value={resOpt}>
                      {resOpt || 'All results'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <DataTable
              columns={roundColumns}
              data={rounds}
              emptyMessage="No round transactions found in the 7-day hot window for these filters."
              onRowClick={(row) => setSelectedRound(row)}
            />

            {pagination.totalPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs sm:text-sm">
                <p className="text-slate-600">
                  Page <strong>{pagination.page}</strong> of{' '}
                  <strong>{pagination.totalPages}</strong> ({pagination.total} rounds)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(pagination.totalPages, p + 1))
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* Round Transaction Breakdown Modal */}
      <dialog
        ref={roundDialogRef}
        aria-labelledby="round-txns-title"
        onCancel={(e) => {
          e.preventDefault()
          setSelectedRound(null)
        }}
        className="m-auto w-[min(720px,calc(100vw-2rem))] max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl text-slate-900"
      >
        {selectedRound && (
          <div className="p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 id="round-txns-title" className="text-lg font-semibold text-slate-900">
                  Round {selectedRound.roundId}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedRound.gameName || selectedRound.gameCode} ·{' '}
                  {selectedRound.operatorName || selectedRound.operatorId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRound(null)}
                aria-label="Close round details"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 mb-1">Bet</p>
                <p className="font-semibold text-slate-900">
                  {formatCurrency(selectedRound.betAmount, selectedRound.currency || currency)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 mb-1">Winning</p>
                <p className="font-semibold text-emerald-700">
                  {formatCurrency(selectedRound.payout, selectedRound.currency || currency)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 mb-1">Net</p>
                <p
                  className={`font-semibold ${
                    Number(selectedRound.netAmount || 0) >= 0
                      ? 'text-emerald-700'
                      : 'text-red-600'
                  }`}
                >
                  {Number(selectedRound.netAmount || 0) > 0 ? '+' : ''}
                  {formatCurrency(selectedRound.netAmount, selectedRound.currency || currency)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 mb-1">Result</p>
                <StatusBadge status={selectedRound.result} />
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                Transactions in this round
              </h3>
              {(selectedRound.transactions || []).map((tx) => (
                <div
                  key={tx._id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-mono font-semibold text-slate-900">
                      tranid: {tx.tranid}
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      {tx.gameType} · ttype {tx.ttype} · {formatDateTime(tx.createdAt)}
                    </p>
                    {tx.error && (
                      <p className="text-red-600 mt-1">{tx.error}</p>
                    )}
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-slate-800">
                      Bet: <strong>{formatCurrency(tx.bet, selectedRound.currency || currency)}</strong>{' '}
                      · Win:{' '}
                      <strong className="text-emerald-700">
                        {formatCurrency(tx.win, selectedRound.currency || currency)}
                      </strong>
                    </p>
                    {tx.balance !== null && (
                      <p className="text-slate-500 mt-0.5">
                        Balance: {formatCurrency(tx.balance, selectedRound.currency || currency)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}

export default PlayerHistory
