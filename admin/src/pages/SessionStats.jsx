import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CreditCard,
  DollarSign,
  Layers,
  MinusCircle,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react'
import { getGames, getOperators } from '../api/axios'
import {
  formatCurrency,
  getSessionStatsOverview,
  getStatsByGame,
  getStatsByOperator,
} from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import SessionReportFilters from '../components/SessionReportFilters'
import StatCard from '../components/StatCard'
import {
  DATE_PRESETS,
  formatRangeLabel,
  getPresetDateRange,
  toDatetimeLocalValue,
} from '../utils/datePresets'

const MODES = [
  { id: 'all', label: 'All Overview' },
  { id: 'operator', label: 'By Operator' },
  { id: 'game', label: 'By Game' },
]

function SummaryCard({ label, value, tone = 'default', icon, color }) {
  return (
    <StatCard
      label={label}
      value={value}
      tone={tone}
      icon={icon}
      color={color || (tone === 'win' ? '#059669' : tone === 'loss' ? '#dc2626' : '#6366f1')}
    />
  )
}

function SessionStats() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawMode = searchParams.get('mode')
  const mode =
    rawMode === 'operator' || rawMode === 'game' ? rawMode : 'all'

  const [operators, setOperators] = useState([])
  const [games, setGames] = useState([])
  const [summary, setSummary] = useState(null)
  const [byPlayer, setByPlayer] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)

  const initialFrom = searchParams.get('from') || ''
  const initialTo = searchParams.get('to') || ''
  const rawPreset = searchParams.get('preset')
  const validPresetIds = DATE_PRESETS.map((p) => p.id)
  const initialPreset = validPresetIds.includes(rawPreset)
    ? rawPreset
    : initialFrom || initialTo
      ? 'custom'
      : 'all'

  const [operatorId, setOperatorId] = useState(searchParams.get('operatorId') || '')
  const [gameCode, setGameCode] = useState(searchParams.get('gameCode') || '')
  const [preset, setPreset] = useState(initialPreset)
  const [from, setFrom] = useState(initialFrom)
  const [to, setTo] = useState(initialTo)

  useEffect(() => {
    const loadOptions = async () => {
      try {
        const [operatorsRes, gamesRes] = await Promise.all([
          getOperators(),
          getGames({ status: 'ACTIVE' }),
        ])
        setOperators(operatorsRes.data?.operators || operatorsRes.data || [])
        setGames(gamesRes.data?.games || gamesRes.data || [])
      } catch {
        setOperators([])
        setGames([])
      }
    }
    loadOptions()
  }, [])

  const getRangeForPreset = useCallback(
    (targetPreset, customFrom = from, customTo = to) => {
      if (targetPreset === 'custom') {
        return {
          fromDate: customFrom ? new Date(customFrom) : null,
          toDate: customTo ? new Date(customTo) : null,
        }
      }
      const { from: start, to: end } = getPresetDateRange(targetPreset)
      return { fromDate: start, toDate: end }
    },
    [from, to]
  )

  const activeRange = useMemo(
    () => getRangeForPreset(preset, from, to),
    [getRangeForPreset, preset, from, to]
  )

  const fetchStats = useCallback(
    async (overridePreset) => {
      const targetPreset =
        typeof overridePreset === 'string' ? overridePreset : preset
      const range = getRangeForPreset(targetPreset, from, to)

      const params = {}
      if (operatorId) params.operatorId = operatorId
      if (gameCode) params.gameCode = gameCode
      if (range.fromDate && !Number.isNaN(range.fromDate.getTime())) {
        params.from = range.fromDate.toISOString()
      }
      if (range.toDate && !Number.isNaN(range.toDate.getTime())) {
        params.to = range.toDate.toISOString()
      }

      if (mode === 'operator' && !params.operatorId) {
        setError('Select an operator to load stats.')
        setLoaded(false)
        return
      }
      if (mode === 'game' && !params.gameCode) {
        setError('Select a game to load stats.')
        setLoaded(false)
        return
      }

      setLoading(true)
      setError('')
      try {
        const { data } =
          mode === 'operator'
            ? await getStatsByOperator(params)
            : mode === 'game'
              ? await getStatsByGame(params)
              : await getSessionStatsOverview(params)

        setSummary(data.summary || null)
        setByPlayer(Array.isArray(data.byPlayer) ? data.byPlayer : [])
        setLoaded(true)

        const nextParams = new URLSearchParams({ mode })
        if (operatorId) nextParams.set('operatorId', operatorId)
        if (gameCode) nextParams.set('gameCode', gameCode)
        if (targetPreset !== 'all') nextParams.set('preset', targetPreset)
        if (targetPreset === 'custom') {
          if (from) nextParams.set('from', from)
          if (to) nextParams.set('to', to)
        }
        setSearchParams(nextParams, { replace: true })
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Failed to load session stats')
        setSummary(null)
        setByPlayer([])
        setLoaded(false)
      } finally {
        setLoading(false)
      }
    },
    [getRangeForPreset, preset, from, to, operatorId, gameCode, mode, setSearchParams]
  )

  const handleSelectPreset = (nextPreset) => {
    if (nextPreset === 'custom') {
      if (preset !== 'custom') {
        const current = getPresetDateRange(preset === 'all' ? 'today' : preset)
        setFrom(current.from ? toDatetimeLocalValue(current.from) : '')
        setTo(current.to ? toDatetimeLocalValue(current.to) : '')
      }
      setPreset('custom')
      return
    }

    setPreset(nextPreset)
    setFrom('')
    setTo('')

    const hasRequired =
      mode === 'all' ||
      (mode === 'operator' && operatorId) ||
      (mode === 'game' && gameCode)
    if (hasRequired) {
      fetchStats(nextPreset)
    }
  }

  useEffect(() => {
    const hasRequired =
      mode === 'all' ||
      (mode === 'operator' && operatorId) ||
      (mode === 'game' && gameCode)
    if (hasRequired) {
      fetchStats()
    }
  }, [mode])

  const playerColumns = useMemo(
    () => [
      {
        key: 'playerUsername',
        label: 'Player',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">{row.playerUsername || '—'}</p>
            <p className="text-xs text-slate-400 font-mono">{row.playerId || '—'}</p>
          </div>
        ),
      },
      { key: 'totalRounds', label: 'Rounds' },
      { key: 'wins', label: 'Wins', render: (row) => <span className="text-emerald-600 font-medium">{row.wins ?? 0}</span> },
      { key: 'losses', label: 'Losses', render: (row) => <span className="text-red-600 font-medium">{row.losses ?? 0}</span> },
      { key: 'draws', label: 'Draws' },
      { key: 'totalBet', label: 'Total Bet', render: (row) => formatCurrency(row.totalBet) },
      { key: 'totalPayout', label: 'Total Payout', render: (row) => formatCurrency(row.totalPayout) },
      {
        key: 'netPayout',
        label: 'Net Payout',
        render: (row) => {
          const value = Number(row.netPayout ?? 0)
          const className =
            value > 0 ? 'text-emerald-600 font-semibold' : value < 0 ? 'text-red-600 font-semibold' : 'text-slate-700'
          return <span className={className}>{formatCurrency(value)}</span>
        },
      },
    ],
    []
  )

  const netOverall = (summary?.totalBet ?? 0) - (summary?.totalPayout ?? 0)

  return (
    <>
      <Link
        to="/sessions"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Sessions
      </Link>

      <PageHeader
        title="Session Stats"
        description="Session totals and win/loss breakdown across operators and games"
      />

      <div className="flex flex-wrap gap-2 mb-4">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSearchParams({ mode: item.id })
              setLoaded(false)
              setError('')
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium border transition-colors ${
              mode === item.id
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-200'
            }`}
          >
            {item.label}
          </button>
        ))}
        <Link
          to="/sessions/round-events"
          className="ml-auto inline-flex items-center rounded-xl px-4 py-2 text-sm font-medium border border-slate-200 bg-white text-slate-600 hover:border-indigo-200"
        >
          View Round Events
        </Link>
      </div>

      <SessionReportFilters
        operators={operators}
        games={games}
        showOperator
        showGame
        showDatePresets
        preset={preset}
        activeRangeLabel={formatRangeLabel(activeRange.fromDate, activeRange.toDate)}
        operatorId={operatorId}
        gameCode={gameCode}
        from={from}
        to={to}
        onOperatorChange={setOperatorId}
        onGameChange={setGameCode}
        onPresetChange={handleSelectPreset}
        onFromChange={setFrom}
        onToChange={setTo}
        onSubmit={() => fetchStats()}
        loading={loading}
      />

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {error}
        </div>
      )}

      {loading && !loaded ? (
        <LoadingSpinner />
      ) : loaded && summary ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
            <SummaryCard
              label="Total Sessions"
              value={summary.totalSessions ?? 0}
              icon={Layers}
              color="#6366f1"
            />
            <SummaryCard
              label="Active Sessions"
              value={summary.activeSessions ?? 0}
              icon={Activity}
              color="#059669"
            />
            <SummaryCard
              label="Unique Players"
              value={summary.uniquePlayers ?? 0}
              icon={Users}
              color="#3b82f6"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-4">
            <SummaryCard label="Total Rounds" value={summary.totalRounds ?? 0} icon={RotateCcw} color="#6366f1" />
            <SummaryCard label="Wins" value={summary.wins ?? 0} tone="win" icon={TrendingUp} color="#059669" />
            <SummaryCard label="Losses" value={summary.losses ?? 0} tone="loss" icon={TrendingDown} color="#dc2626" />
            <SummaryCard label="Draws / Unknown" value={`${summary.draws ?? 0} / ${summary.unknown ?? 0}`} icon={MinusCircle} color="#d97706" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <SummaryCard label="Total Bet" value={formatCurrency(summary.totalBet)} icon={CreditCard} color="#4f46e5" />
            <SummaryCard label="Total Payout" value={formatCurrency(summary.totalPayout)} icon={ArrowUpRight} color="#059669" />
            <SummaryCard
              label="Net (Bet − Payout)"
              value={formatCurrency(netOverall)}
              tone={netOverall > 0 ? 'win' : netOverall < 0 ? 'loss' : 'default'}
              icon={DollarSign}
              color={netOverall >= 0 ? '#059669' : '#dc2626'}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              <h3 className="text-base font-semibold text-slate-900">Per-Player Breakdown</h3>
            </div>
            <DataTable
              columns={playerColumns}
              data={byPlayer}
              emptyMessage="No player stats for the selected filters."
            />
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500">
          <BarChart3 className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <p>Select {mode === 'operator' ? 'an operator' : 'a game'} and apply filters to view stats.</p>
        </div>
      )}
    </>
  )
}

export default SessionStats
