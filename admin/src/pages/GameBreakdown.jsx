import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  BarChart3,
  Calendar,
  CreditCard,
  DollarSign,
  Download,
  Gamepad2,
  Percent,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { getOperators, getRevenue } from '../api/axios'
import { formatCurrency } from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatCard from '../components/StatCard'
import {
  DATE_PRESETS,
  formatRangeLabel,
  getPresetDateRange,
  toDatetimeLocalValue,
} from '../utils/datePresets'

const escapeCsvCell = (value) => {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function GameBreakdown() {
  const [searchParams, setSearchParams] = useSearchParams()

  const initialFrom = searchParams.get('from') || ''
  const initialTo = searchParams.get('to') || ''
  const rawPreset = searchParams.get('preset')
  const validPresetIds = DATE_PRESETS.map((p) => p.id)
  const initialPreset = validPresetIds.includes(rawPreset)
    ? rawPreset
    : initialFrom || initialTo
      ? 'custom'
      : 'all'

  const [data, setData] = useState(null)
  const [operators, setOperators] = useState([])
  const [operatorId, setOperatorId] = useState(
    searchParams.get('operatorId') || ''
  )
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '')
  const [preset, setPreset] = useState(initialPreset)
  const [from, setFrom] = useState(initialFrom)
  const [to, setTo] = useState(initialTo)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getOperators()
      .then(({ data: opRes }) => setOperators(opRes.operators || []))
      .catch(() => setOperators([]))
  }, [])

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

  const fetchBreakdown = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {}
      if (operatorId) params.operatorId = operatorId
      if (activeRange.fromDate && !Number.isNaN(activeRange.fromDate.getTime())) {
        params.from = activeRange.fromDate.toISOString()
      }
      if (activeRange.toDate && !Number.isNaN(activeRange.toDate.getTime())) {
        params.to = activeRange.toDate.toISOString()
      }

      const { data: response } = await getRevenue(params)
      setData(response)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to load game breakdown'
      )
    } finally {
      setLoading(false)
    }
  }, [operatorId, activeRange])

  useEffect(() => {
    const params = new URLSearchParams()
    if (operatorId) params.set('operatorId', operatorId)
    if (searchQuery.trim()) params.set('q', searchQuery.trim())
    if (preset !== 'all') params.set('preset', preset)
    if (preset === 'custom') {
      if (from) params.set('from', from)
      if (to) params.set('to', to)
    }
    setSearchParams(params, { replace: true })
    fetchBreakdown()
  }, [operatorId, searchQuery, preset, from, to, fetchBreakdown, setSearchParams])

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
  }

  const handleReset = () => {
    setOperatorId('')
    setSearchQuery('')
    setPreset('all')
    setFrom('')
    setTo('')
  }

  const filteredGames = useMemo(() => {
    const list = Array.isArray(data?.byGame) ? data.byGame : []
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return list
    return list.filter((g) => {
      const name = String(g.name || '').toLowerCase()
      const code = String(g.code || '').toLowerCase()
      return name.includes(needle) || code.includes(needle)
    })
  }, [data, searchQuery])

  const summary = useMemo(() => {
    let totalBet = 0
    let totalPayout = 0
    let totalRevenue = 0
    let totalRounds = 0

    for (const g of filteredGames) {
      totalBet += Number(g.bets || 0)
      totalPayout += Number(g.payouts || 0)
      totalRevenue += Number(g.revenue || 0)
      totalRounds += Number(g.rounds || 0)
    }

    return {
      gameCount: filteredGames.length,
      totalBet: Math.round(totalBet * 100) / 100,
      totalPayout: Math.round(totalPayout * 100) / 100,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalRounds,
      rtp:
        totalBet > 0
          ? Math.round((totalPayout / totalBet) * 10000) / 100
          : 0,
    }
  }, [filteredGames])

  const handleExportCsv = () => {
    const headers = [
      'Game Name',
      'Game Code',
      'Operator Scope',
      'Players',
      'Rounds',
      'Total Bets (INR)',
      'Total Payouts (INR)',
      'Actual RTP (%)',
      'GGR (INR)',
      'Share (%)',
      'Date Range',
    ]

    const scopeLabel = operatorId || 'All Operators'
    const rangeText = formatRangeLabel(activeRange.fromDate, activeRange.toDate)
    const rows = filteredGames.map((row) => [
      row.name || row.code,
      row.code,
      scopeLabel,
      row.players ?? 0,
      row.rounds ?? 0,
      Number(row.bets ?? 0).toFixed(2),
      Number(row.payouts ?? 0).toFixed(2),
      Number(row.rtp ?? 0).toFixed(2),
      Number(row.revenue ?? 0).toFixed(2),
      Number(row.share ?? 0).toFixed(1),
      rangeText,
    ])

    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const dateStamp = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `game-breakdown-${operatorId ? `${operatorId.toLowerCase()}-` : 'all-operators-'}${dateStamp}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const columns = useMemo(
    () => [
      {
        key: 'name',
        label: 'Game',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">{row.name || row.code}</p>
            <p className="text-xs font-mono text-slate-400">{row.code}</p>
          </div>
        ),
      },
      {
        key: 'players',
        label: 'Players',
        render: (row) => (row.players ?? 0).toLocaleString('en-IN'),
      },
      {
        key: 'rounds',
        label: 'Rounds',
        render: (row) => (row.rounds ?? 0).toLocaleString('en-IN'),
      },
      {
        key: 'bets',
        label: 'Total Bets',
        render: (row) => formatCurrency(row.bets ?? 0),
      },
      {
        key: 'payouts',
        label: 'Total Payouts',
        render: (row) => formatCurrency(row.payouts ?? 0),
      },
      {
        key: 'rtp',
        label: 'Actual RTP',
        render: (row) => `${Number(row.rtp ?? 0).toFixed(2)}%`,
      },
      {
        key: 'share',
        label: 'Share',
        render: (row) => `${Number(row.share ?? 0).toFixed(1)}%`,
      },
      {
        key: 'revenue',
        label: 'GGR (Bets − Payouts)',
        className: 'text-right',
        render: (row) => {
          const val = Number(row.revenue ?? 0)
          const cls =
            val > 0
              ? 'text-emerald-600 font-semibold'
              : val < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-700 font-medium'
          return <span className={cls}>{formatCurrency(val)}</span>
        },
      },
      {
        key: 'actions',
        label: 'Drill-down',
        className: 'text-right',
        render: (row) => {
          const opQuery = operatorId
            ? `&operatorId=${encodeURIComponent(operatorId)}`
            : ''
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Link
                to={`/sessions/stats?mode=game&gameCode=${encodeURIComponent(row.code)}${opQuery}`}
                title="View Game Session Stats"
                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200"
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={`/rounds?gameCode=${encodeURIComponent(row.code)}${opQuery}`}
                title="View Game Rounds"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 border border-transparent hover:border-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Link>
            </div>
          )
        },
      },
    ],
    [operatorId]
  )

  const hasFilters = Boolean(operatorId || searchQuery.trim() || preset !== 'all')

  return (
    <>
      <PageHeader
        title={`Game Breakdown${operatorId ? ` (${operatorId})` : ' (All Operators)'}`}
        description="Per-game bets, payouts, RTP, and GGR across all operators or a selected operator"
        action={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || !filteredGames.length}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        }
      />

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm mb-6 space-y-4">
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="game-breakdown-search"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Search Game
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="game-breakdown-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Game name or code..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="game-breakdown-operator"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Operator Scope
            </label>
            <select
              id="game-breakdown-operator"
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              <option value="">All Operators (Combined)</option>
              {operators.map((op) => {
                const code = op.partner_code || op.operatorId
                const label = op.operator_name || op.name
                return (
                  <option key={op._id} value={code}>
                    {label} ({code})
                  </option>
                )
              })}
            </select>
          </div>

          {hasFilters && (
            <div className="flex items-center">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600"
              >
                <X aria-hidden="true" className="w-4 h-4" />
                Reset
              </button>
            </div>
          )}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label
                htmlFor="game-breakdown-from"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                From
              </label>
              <input
                id="game-breakdown-from"
                type="datetime-local"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>

            <div>
              <label
                htmlFor="game-breakdown-to"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                To
              </label>
              <input
                id="game-breakdown-to"
                type="datetime-local"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              title="Games"
              value={summary.gameCount}
              icon={Gamepad2}
              color="#6366f1"
            />
            <StatCard
              title="Total Bets"
              value={formatCurrency(summary.totalBet)}
              icon={CreditCard}
              color="#4f46e5"
            />
            <StatCard
              title="Total Payouts"
              value={formatCurrency(summary.totalPayout)}
              icon={ArrowUpRight}
              color="#3b82f6"
            />
            <StatCard
              title="Combined GGR"
              value={formatCurrency(summary.totalRevenue)}
              tone={
                summary.totalRevenue > 0
                  ? 'win'
                  : summary.totalRevenue < 0
                    ? 'loss'
                    : 'default'
              }
              icon={DollarSign}
              color={summary.totalRevenue >= 0 ? '#16a34a' : '#dc2626'}
            />
            <StatCard
              title="Actual RTP"
              value={`${summary.rtp.toFixed(2)}%`}
              icon={Percent}
              color="#8b5cf6"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gamepad2 className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Games Report
                  {operatorId ? ` (${operatorId})` : ' (All Operators)'}
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                {summary.gameCount} game{summary.gameCount === 1 ? '' : 's'} •{' '}
                {summary.totalRounds.toLocaleString('en-IN')} rounds
              </p>
            </div>

            <DataTable
              columns={columns}
              data={filteredGames}
              emptyMessage="No game activity recorded for the selected filters."
            />
          </div>
        </div>
      )}
    </>
  )
}

export default GameBreakdown
