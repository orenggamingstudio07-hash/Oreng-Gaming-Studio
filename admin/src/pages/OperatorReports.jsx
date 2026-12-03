import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CalendarDays,
  CreditCard,
  DollarSign,
  Download,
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
import StatusBadge from '../components/StatusBadge'
import {
  DATE_PRESETS,
  formatRangeLabel,
  getPresetDateRange,
  toDatetimeLocalValue,
} from '../utils/datePresets'
import { formatSettlementCycle, getSettlementCycleMeta } from '../utils/settlementCycles'

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
]

const escapeCsvCell = (value) => {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

const formatRate = (rate) =>
  `${Number(rate ?? 0).toFixed(2).replace(/\.00$/, '')}%`

function OperatorReports() {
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
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get('status') || ''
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

  const fetchReport = useCallback(async () => {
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
          'Failed to load operator reports'
      )
    } finally {
      setLoading(false)
    }
  }, [operatorId, activeRange])

  useEffect(() => {
    const params = new URLSearchParams()
    if (operatorId) params.set('operatorId', operatorId)
    if (statusFilter) params.set('status', statusFilter)
    if (searchQuery.trim()) params.set('q', searchQuery.trim())
    if (preset !== 'all') params.set('preset', preset)
    if (preset === 'custom') {
      if (from) params.set('from', from)
      if (to) params.set('to', to)
    }
    setSearchParams(params, { replace: true })
    fetchReport()
  }, [
    operatorId,
    statusFilter,
    searchQuery,
    preset,
    from,
    to,
    fetchReport,
    setSearchParams,
  ])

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
    setStatusFilter('')
    setSearchQuery('')
    setPreset('all')
    setFrom('')
    setTo('')
  }

  const filteredOperators = useMemo(() => {
    const list = Array.isArray(data?.byOperator) ? data.byOperator : []
    const needle = searchQuery.trim().toLowerCase()
    return list.filter((op) => {
      if (
        statusFilter &&
        String(op.status || '').toLowerCase() !== statusFilter
      ) {
        return false
      }
      if (needle) {
        const name = String(op.operatorName || '').toLowerCase()
        const code = String(op.operatorId || '').toLowerCase()
        if (!name.includes(needle) && !code.includes(needle)) {
          return false
        }
      }
      return true
    })
  }, [data, statusFilter, searchQuery])

  const reportSummary = useMemo(() => {
    let totalBet = 0
    let totalPayout = 0
    let totalRevenue = 0
    let totalGgrAmount = 0
    let totalRounds = 0
    let totalPlayers = 0

    for (const op of filteredOperators) {
      totalBet += Number(op.totalBet || 0)
      totalPayout += Number(op.totalPayout || 0)
      totalRevenue += Number(op.revenue || 0)
      totalGgrAmount += Number(op.ggrAmount || 0)
      totalRounds += Number(op.rounds || 0)
      totalPlayers += Number(op.players || 0)
    }

    return {
      operatorCount: filteredOperators.length,
      totalBet: Math.round(totalBet * 100) / 100,
      totalPayout: Math.round(totalPayout * 100) / 100,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalGgrAmount: Math.round(totalGgrAmount * 100) / 100,
      totalRounds,
      totalPlayers,
      rtp:
        totalBet > 0
          ? Math.round((totalPayout / totalBet) * 10000) / 100
          : 0,
    }
  }, [filteredOperators])

  const handleExportCsv = () => {
    const headers = [
      'Operator Name',
      'Partner Code',
      'Status',
      'Players',
      'Rounds',
      'Total Bets (INR)',
      'Total Payouts (INR)',
      'Actual RTP (%)',
      'GGR (INR)',
      'GGR Rate (%)',
      'GGR Fee (INR)',
      'Operator Net (INR)',
      'Settlement Cycle',
      'Date Range',
    ]

    const rangeText = formatRangeLabel(activeRange.fromDate, activeRange.toDate)
    const rows = filteredOperators.map((row) => {
      const revenue = Number(row.revenue ?? 0)
      const ggrAmount = Number(row.ggrAmount ?? 0)
      const operatorNet = Math.round((revenue - ggrAmount) * 100) / 100
      return [
        row.operatorName || row.operatorId,
        row.operatorId,
        row.status || 'active',
        row.players ?? 0,
        row.rounds ?? 0,
        Number(row.totalBet ?? 0).toFixed(2),
        Number(row.totalPayout ?? 0).toFixed(2),
        Number(row.rtp ?? 0).toFixed(2),
        revenue.toFixed(2),
        Number(row.ggrRate ?? 0).toFixed(2),
        ggrAmount.toFixed(2),
        operatorNet.toFixed(2),
        formatSettlementCycle(row.settlementCycle),
        rangeText,
      ]
    })

    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const dateStamp = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `operator-report-${operatorId ? `${operatorId.toLowerCase()}-` : ''}${dateStamp}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const operatorColumns = useMemo(
    () => [
      {
        key: 'operatorName',
        label: 'Operator',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">
              {row.operatorName || row.operatorId}
            </p>
            <p className="text-xs font-mono text-slate-400">{row.operatorId}</p>
          </div>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => <StatusBadge status={row.status || 'active'} />,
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
        key: 'totalBet',
        label: 'Total Bets',
        render: (row) => formatCurrency(row.totalBet ?? 0),
      },
      {
        key: 'totalPayout',
        label: 'Total Payouts',
        render: (row) => formatCurrency(row.totalPayout ?? 0),
      },
      {
        key: 'rtp',
        label: 'Actual RTP',
        render: (row) => `${Number(row.rtp ?? 0).toFixed(2)}%`,
      },
      {
        key: 'revenue',
        label: 'GGR',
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
        key: 'ggrRate',
        label: 'GGR %',
        className: 'text-right',
        render: (row) => (
          <span className="font-medium text-slate-700">
            {formatRate(row.ggrRate)}
          </span>
        ),
      },
      {
        key: 'settlementCycle',
        label: 'Settlement',
        render: (row) => {
          const meta = getSettlementCycleMeta(row.settlementCycle)
          return (
            <span
              title={meta?.description || ''}
              className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
            >
              {formatSettlementCycle(row.settlementCycle)}
            </span>
          )
        },
      },
      {
        key: 'ggrAmount',
        label: 'GGR Fee',
        className: 'text-right',
        render: (row) => {
          const val = Number(row.ggrAmount ?? 0)
          const cls =
            val > 0
              ? 'text-indigo-600 font-semibold'
              : val < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-700 font-medium'
          return <span className={cls}>{formatCurrency(val)}</span>
        },
      },
      {
        key: 'operatorNet',
        label: 'Operator Net',
        className: 'text-right',
        render: (row) => {
          const net =
            Math.round(
              (Number(row.revenue ?? 0) - Number(row.ggrAmount ?? 0)) * 100
            ) / 100
          const cls =
            net > 0
              ? 'text-slate-900 font-semibold'
              : net < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-600'
          return <span className={cls}>{formatCurrency(net)}</span>
        },
      },
      {
        key: 'actions',
        label: 'Drill-down',
        className: 'text-right',
        render: (row) => {
          const isFocused = operatorId === row.operatorId
          return (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setOperatorId(isFocused ? '' : row.operatorId)
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  isFocused
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-200 hover:text-indigo-600'
                }`}
              >
                {isFocused ? 'Showing' : 'Focus'}
              </button>
              <Link
                to={`/sessions/stats?mode=operator&operatorId=${encodeURIComponent(row.operatorId)}`}
                onClick={(e) => e.stopPropagation()}
                title="View Session Stats"
                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200"
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={`/rounds?operatorId=${encodeURIComponent(row.operatorId)}`}
                onClick={(e) => e.stopPropagation()}
                title="View Rounds"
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

  const dailyColumns = useMemo(
    () => [
      {
        key: 'date',
        label: 'Date',
        render: (row) => (
          <span className="font-medium text-slate-900">
            {row.isoDate || row.date}
          </span>
        ),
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
        key: 'value',
        label: 'GGR',
        className: 'text-right',
        render: (row) => {
          const val = Number(row.value ?? 0)
          const cls =
            val > 0
              ? 'text-emerald-600 font-semibold'
              : val < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-700 font-medium'
          return <span className={cls}>{formatCurrency(val)}</span>
        },
      },
    ],
    []
  )

  const dailyRows = useMemo(
    () => [...(Array.isArray(data?.revenueChart) ? data.revenueChart : [])].reverse(),
    [data]
  )
  const hasFilters = Boolean(
    operatorId || statusFilter || searchQuery.trim() || preset !== 'all'
  )

  return (
    <>
      <PageHeader
        title="Operator Reports"
        description="Financial and GGR settlement reports per operator with date range filtering and CSV export"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={
                operatorId
                  ? `/game-breakdown?operatorId=${encodeURIComponent(operatorId)}`
                  : '/game-breakdown'
              }
              className="inline-flex items-center gap-2 bg-white border border-slate-200 hover:border-indigo-200 hover:text-indigo-600 text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
            >
              Game Breakdown
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || !filteredOperators.length}
              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="report-search"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Search Operator
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="report-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name or partner code..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="report-operator"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Operator Scope
            </label>
            <select
              id="report-operator"
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              <option value="">All Operators</option>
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

          <div>
            <label
              htmlFor="report-status"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Status
            </label>
            <select
              id="report-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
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
                htmlFor="report-from"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                From
              </label>
              <input
                id="report-from"
                type="datetime-local"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>

            <div>
              <label
                htmlFor="report-to"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                To
              </label>
              <input
                id="report-to"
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
              title="Operators"
              value={reportSummary.operatorCount}
              icon={Building2}
              color="#6366f1"
            />
            <StatCard
              title="Total Bets"
              value={formatCurrency(reportSummary.totalBet)}
              icon={CreditCard}
              color="#4f46e5"
            />
            <StatCard
              title="Total Payouts"
              value={formatCurrency(reportSummary.totalPayout)}
              icon={ArrowUpRight}
              color="#3b82f6"
            />
            <StatCard
              title="Combined GGR"
              value={formatCurrency(reportSummary.totalRevenue)}
              tone={
                reportSummary.totalRevenue > 0
                  ? 'win'
                  : reportSummary.totalRevenue < 0
                    ? 'loss'
                    : 'default'
              }
              icon={DollarSign}
              color={reportSummary.totalRevenue >= 0 ? '#16a34a' : '#dc2626'}
            />
            <StatCard
              title="Total GGR Fee"
              value={formatCurrency(reportSummary.totalGgrAmount)}
              icon={Percent}
              color="#7c3aed"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Operator Financial Summary
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                {reportSummary.operatorCount} operator
                {reportSummary.operatorCount === 1 ? '' : 's'} •{' '}
                {reportSummary.totalRounds.toLocaleString('en-IN')} rounds • RTP{' '}
                {reportSummary.rtp.toFixed(2)}%
              </p>
            </div>

            <DataTable
              columns={operatorColumns}
              data={filteredOperators}
              emptyMessage="No operators match the selected report filters."
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Daily Breakdown
                  {operatorId ? ` (${operatorId})` : ' (All Operators)'}
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                {dailyRows.length} day{dailyRows.length === 1 ? '' : 's'}
              </span>
            </div>

            <DataTable
              columns={dailyColumns}
              data={dailyRows}
              emptyMessage="No daily activity recorded for the selected scope."
            />
          </div>
        </div>
      )}
    </>
  )
}

export default OperatorReports
