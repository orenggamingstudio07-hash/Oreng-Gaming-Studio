import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Download,
  Loader2,
  Percent,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import {
  getOperators,
  getSettlementReport,
  updateSettlementStatus,
} from '../api/axios'
import { formatCurrency } from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatCard from '../components/StatCard'
import StatusBadge from '../components/StatusBadge'
import { formatRangeLabel, toDatetimeLocalValue } from '../utils/datePresets'
import {
  SETTLEMENT_CYCLES,
  formatSettlementCycle,
  getSettlementCycleMeta,
} from '../utils/settlementCycles'

const PERIOD_MODES = [
  { id: 'current', label: 'Current Cycle' },
  { id: 'previous', label: 'Last Completed Cycle' },
  { id: 'custom', label: 'Custom Range' },
]

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
]

const PAYMENT_STATUS_OPTIONS = [
  { value: '', label: 'All cycle statuses' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'paid', label: 'Paid' },
]

const escapeCsvCell = (value) => {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

const formatWindowDates = (startIso, endIso) => {
  if (!startIso && !endIso) return 'All Time'
  return formatRangeLabel(
    startIso ? new Date(startIso) : null,
    endIso ? new Date(endIso) : null
  )
}

const formatDateShort = (iso) => {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function SettlementReport() {
  const [searchParams, setSearchParams] = useSearchParams()

  const rawPeriod = searchParams.get('period')
  const initialPeriod =
    rawPeriod === 'previous' || rawPeriod === 'custom' ? rawPeriod : 'current'

  const [data, setData] = useState(null)
  const [operators, setOperators] = useState([])
  const [period, setPeriod] = useState(initialPeriod)
  const [settlementCycle, setSettlementCycle] = useState(
    searchParams.get('cycle') || ''
  )
  const [operatorId, setOperatorId] = useState(
    searchParams.get('operatorId') || ''
  )
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get('status') || ''
  )
  const [paymentStatusFilter, setPaymentStatusFilter] = useState(
    searchParams.get('paymentStatus') || ''
  )
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '')
  const [from, setFrom] = useState(searchParams.get('from') || '')
  const [to, setTo] = useState(searchParams.get('to') || '')
  const [loading, setLoading] = useState(true)
  const [updatingKey, setUpdatingKey] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    getOperators()
      .then(({ data: opRes }) => setOperators(opRes.operators || []))
      .catch(() => setOperators([]))
  }, [])

  const fetchSettlements = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {
        period,
        tzOffset: new Date().getTimezoneOffset(),
      }
      if (settlementCycle) params.settlementCycle = settlementCycle
      if (operatorId) params.operatorId = operatorId
      if (statusFilter) params.status = statusFilter
      if (period === 'custom') {
        if (from) params.from = new Date(from).toISOString()
        if (to) params.to = new Date(to).toISOString()
      }

      const { data: response } = await getSettlementReport(params)
      setData(response)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to load settlement report'
      )
    } finally {
      setLoading(false)
    }
  }, [period, settlementCycle, operatorId, statusFilter, from, to])

  useEffect(() => {
    const params = new URLSearchParams()
    if (period !== 'current') params.set('period', period)
    if (settlementCycle) params.set('cycle', settlementCycle)
    if (operatorId) params.set('operatorId', operatorId)
    if (statusFilter) params.set('status', statusFilter)
    if (paymentStatusFilter) params.set('paymentStatus', paymentStatusFilter)
    if (searchQuery.trim()) params.set('q', searchQuery.trim())
    if (period === 'custom') {
      if (from) params.set('from', from)
      if (to) params.set('to', to)
    }
    setSearchParams(params, { replace: true })
    fetchSettlements()
  }, [
    period,
    settlementCycle,
    operatorId,
    statusFilter,
    paymentStatusFilter,
    searchQuery,
    from,
    to,
    fetchSettlements,
    setSearchParams,
  ])

  const handleSelectPeriod = (nextPeriod) => {
    if (nextPeriod === 'custom' && period !== 'custom') {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
      if (!from) setFrom(toDatetimeLocalValue(start))
      if (!to) setTo(toDatetimeLocalValue(end))
    }
    setPeriod(nextPeriod)
  }

  const handleReset = () => {
    setPeriod('current')
    setSettlementCycle('')
    setOperatorId('')
    setStatusFilter('')
    setPaymentStatusFilter('')
    setSearchQuery('')
    setFrom('')
    setTo('')
  }

  const handleTogglePaymentStatus = useCallback(
    async (row) => {
      const key = `${row.operatorId}::${row.periodKey}`
      const nextStatus = row.paymentStatus === 'paid' ? 'unpaid' : 'paid'
      setUpdatingKey(key)
      setError('')
      try {
        let adminName = 'Admin'
        try {
          const parsed = JSON.parse(localStorage.getItem('admin') || '{}')
          adminName = parsed?.name || parsed?.email || 'Admin'
        } catch {
          // ignore parse error
        }

        await updateSettlementStatus({
          operatorId: row.operatorId,
          settlementCycle: row.settlementCycle,
          periodKey: row.periodKey,
          periodStart: row.periodStart,
          periodEnd: row.periodEnd,
          paymentStatus: nextStatus,
          paidBy: adminName,
          ggr: row.ggr,
          ggrRate: row.ggrRate,
          ggrFee: row.ggrFee,
          operatorNet: row.operatorNet,
        })
        await fetchSettlements()
      } catch (err) {
        setError(
          err.response?.data?.message ||
            err.message ||
            'Failed to update settlement status'
        )
      } finally {
        setUpdatingKey('')
      }
    },
    [fetchSettlements]
  )

  const filteredSettlements = useMemo(() => {
    const list = Array.isArray(data?.settlements) ? data.settlements : []
    const needle = searchQuery.trim().toLowerCase()
    return list.filter((row) => {
      if (paymentStatusFilter && row.paymentStatus !== paymentStatusFilter) {
        return false
      }
      if (needle) {
        const name = String(row.operatorName || '').toLowerCase()
        const code = String(row.operatorId || '').toLowerCase()
        if (!name.includes(needle) && !code.includes(needle)) {
          return false
        }
      }
      return true
    })
  }, [data, paymentStatusFilter, searchQuery])

  const summary = useMemo(() => {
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

    for (const row of filteredSettlements) {
      totalBet += Number(row.totalBet || 0)
      totalPayout += Number(row.totalPayout || 0)
      totalGgr += Number(row.ggr || 0)
      const fee = Number(row.ggrFee || 0)
      totalGgrFee += fee
      if (row.paymentStatus === 'paid') {
        paidCount += 1
        paidGgrFee += fee
      } else {
        unpaidCount += 1
        unpaidGgrFee += fee
      }
      totalOperatorNet += Number(row.operatorNet || 0)
      totalRounds += Number(row.rounds || 0)
    }

    return {
      operatorCount: filteredSettlements.length,
      paidCount,
      unpaidCount,
      totalBet: Math.round(totalBet * 100) / 100,
      totalPayout: Math.round(totalPayout * 100) / 100,
      totalGgr: Math.round(totalGgr * 100) / 100,
      totalGgrFee: Math.round(totalGgrFee * 100) / 100,
      paidGgrFee: Math.round(paidGgrFee * 100) / 100,
      unpaidGgrFee: Math.round(unpaidGgrFee * 100) / 100,
      totalOperatorNet: Math.round(totalOperatorNet * 100) / 100,
      totalRounds,
      rtp:
        totalBet > 0
          ? Math.round((totalPayout / totalBet) * 10000) / 100
          : 0,
    }
  }, [filteredSettlements])

  const handleExportCsv = () => {
    const headers = [
      'Operator Name',
      'Partner Code',
      'Status',
      'Settlement Cycle',
      'Settlement Window',
      'Next Settlement',
      'Players',
      'Rounds',
      'Total Bets (INR)',
      'Total Payouts (INR)',
      'Actual RTP (%)',
      'GGR (INR)',
      'GGR Rate (%)',
      'GGR Fee (INR)',
      'Operator Net (INR)',
      'Cycle Status',
      'Paid Date',
    ]

    const rows = filteredSettlements.map((row) => [
      row.operatorName || row.operatorId,
      row.operatorId,
      row.status || 'active',
      formatSettlementCycle(row.settlementCycle),
      formatWindowDates(row.periodStart, row.periodEnd),
      formatDateShort(row.nextSettlementAt),
      row.players ?? 0,
      row.rounds ?? 0,
      Number(row.totalBet ?? 0).toFixed(2),
      Number(row.totalPayout ?? 0).toFixed(2),
      Number(row.rtp ?? 0).toFixed(2),
      Number(row.ggr ?? 0).toFixed(2),
      Number(row.ggrRate ?? 0).toFixed(2),
      Number(row.ggrFee ?? 0).toFixed(2),
      Number(row.operatorNet ?? 0).toFixed(2),
      row.paymentStatus === 'paid' ? 'Paid' : 'Unpaid',
      row.paidAt ? formatDateShort(row.paidAt) : '',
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
    a.download = `settlement-report-${period}${settlementCycle ? `-${settlementCycle}` : ''}-${dateStamp}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const columns = useMemo(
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
        key: 'settlementCycle',
        label: 'Cycle',
        render: (row) => {
          const meta = getSettlementCycleMeta(row.settlementCycle)
          return (
            <div>
              <span
                title={meta?.description || ''}
                className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
              >
                {formatSettlementCycle(row.settlementCycle)}
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {meta?.description}
              </p>
            </div>
          )
        },
      },
      {
        key: 'periodStart',
        label: 'Settlement Window',
        render: (row) => (
          <div>
            <p className="text-xs font-medium text-slate-800">
              {formatWindowDates(row.periodStart, row.periodEnd)}
            </p>
            {row.nextSettlementAt && (
              <p className="text-[11px] text-slate-400">
                Next: {formatDateShort(row.nextSettlementAt)}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'rounds',
        label: 'Rounds / Players',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-800">
              {(row.rounds ?? 0).toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] text-slate-400">
              {(row.players ?? 0).toLocaleString('en-IN')} players
            </p>
          </div>
        ),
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
        key: 'ggr',
        label: 'GGR',
        className: 'text-right',
        render: (row) => {
          const val = Number(row.ggr ?? 0)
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
            {Number(row.ggrRate ?? 0).toFixed(2).replace(/\.00$/, '')}%
          </span>
        ),
      },
      {
        key: 'ggrFee',
        label: 'GGR Fee',
        className: 'text-right',
        render: (row) => {
          const val = Number(row.ggrFee ?? 0)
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
          const val = Number(row.operatorNet ?? 0)
          const cls =
            val > 0
              ? 'text-slate-900 font-semibold'
              : val < 0
                ? 'text-red-600 font-semibold'
                : 'text-slate-600'
          return <span className={cls}>{formatCurrency(val)}</span>
        },
      },
      {
        key: 'paymentStatus',
        label: 'Cycle Status',
        render: (row) => (
          <div>
            <StatusBadge status={row.paymentStatus || 'unpaid'} />
            {row.paymentStatus === 'paid' && row.paidAt && (
              <p className="text-[11px] text-slate-400 mt-0.5">
                {formatDateShort(row.paidAt)}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        label: 'Actions',
        className: 'text-right',
        render: (row) => {
          const rangeQuery = [
            row.periodStart
              ? `from=${encodeURIComponent(row.periodStart)}`
              : '',
            row.periodEnd ? `to=${encodeURIComponent(row.periodEnd)}` : '',
          ]
            .filter(Boolean)
            .join('&')
          const suffix = rangeQuery ? `&${rangeQuery}` : ''
          const rowKey = `${row.operatorId}::${row.periodKey}`
          const isUpdating = updatingKey === rowKey
          const isPaid = row.paymentStatus === 'paid'

          return (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                disabled={isUpdating}
                onClick={(e) => {
                  e.stopPropagation()
                  handleTogglePaymentStatus(row)
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 ${
                  isPaid
                    ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {isUpdating ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3 h-3" />
                )}
                {isPaid ? 'Mark Unpaid' : 'Mark Paid'}
              </button>
              <Link
                to={`/sessions/stats?mode=operator&operatorId=${encodeURIComponent(row.operatorId)}${suffix}`}
                title="View Session Stats for this window"
                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200"
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={`/rounds?operatorId=${encodeURIComponent(row.operatorId)}${suffix}`}
                title="View Rounds for this window"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 border border-transparent hover:border-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Link>
            </div>
          )
        },
      },
    ],
    [updatingKey, handleTogglePaymentStatus]
  )

  const byCycle = Array.isArray(data?.byCycle) ? data.byCycle : []
  const hasFilters = Boolean(
    period !== 'current' ||
      settlementCycle ||
      operatorId ||
      statusFilter ||
      paymentStatusFilter ||
      searchQuery.trim()
  )

  return (
    <>
      <PageHeader
        title="Settlement Report"
        description="Cycle-aligned GGR settlement calculations (Daily, Weekly, Bi-weekly, Monthly) and operator payouts"
        action={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || !filteredSettlements.length}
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
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Settlement period mode">
            {PERIOD_MODES.map((item) => {
              const active = period === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectPeriod(item.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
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

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Settlement cycle filter">
            <button
              type="button"
              onClick={() => setSettlementCycle('')}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                settlementCycle === ''
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Cycles
            </button>
            {SETTLEMENT_CYCLES.map((cycle) => {
              const active = settlementCycle === cycle.value
              return (
                <button
                  key={cycle.value}
                  type="button"
                  title={cycle.description}
                  onClick={() => setSettlementCycle(cycle.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cycle.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="settlement-search"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Search Operator
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="settlement-search"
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
              htmlFor="settlement-operator"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Operator Scope
            </label>
            <select
              id="settlement-operator"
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
              htmlFor="settlement-status"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Operator Status
            </label>
            <select
              id="settlement-status"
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

          <div>
            <label
              htmlFor="settlement-payment-status"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Cycle Status
            </label>
            <select
              id="settlement-payment-status"
              value={paymentStatusFilter}
              onChange={(e) => setPaymentStatusFilter(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              {PAYMENT_STATUS_OPTIONS.map((opt) => (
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

        {period === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label
                htmlFor="settlement-from"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                From
              </label>
              <input
                id="settlement-from"
                type="datetime-local"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>

            <div>
              <label
                htmlFor="settlement-to"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                To
              </label>
              <input
                id="settlement-to"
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

      {loading && !data ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-6">
          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              title="Operators"
              value={summary.operatorCount}
              icon={Building2}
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
              title="Total GGR"
              value={formatCurrency(summary.totalGgr)}
              tone={
                summary.totalGgr > 0
                  ? 'win'
                  : summary.totalGgr < 0
                    ? 'loss'
                    : 'default'
              }
              icon={DollarSign}
              color={summary.totalGgr >= 0 ? '#16a34a' : '#dc2626'}
            />
            <StatCard
              title="Total GGR Fee"
              value={formatCurrency(summary.totalGgrFee)}
              icon={Percent}
              color="#7c3aed"
            />
          </div>

          {/* Cycle Overview Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {byCycle.map((bucket) => {
              const meta = getSettlementCycleMeta(bucket.cycle)
              const active = settlementCycle === bucket.cycle
              return (
                <button
                  key={bucket.cycle}
                  type="button"
                  onClick={() =>
                    setSettlementCycle(active ? '' : bucket.cycle)
                  }
                  className={`text-left bg-white border rounded-xl p-4 shadow-xs transition-all ${
                    active
                      ? 'border-indigo-500 ring-2 ring-indigo-100'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <CalendarClock className="w-4 h-4 text-indigo-600" />
                      {meta?.label || bucket.cycle}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {bucket.operatorCount} op{bucket.operatorCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mb-3">
                    {meta?.description}
                  </p>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <span className="text-slate-500">
                      GGR Fee ({bucket.paidCount ?? 0} paid / {bucket.unpaidCount ?? 0} unpaid):
                    </span>
                    <span className="font-semibold text-indigo-600">
                      {formatCurrency(bucket.totalGgrFee)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Settlements Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Operator Settlement Schedule
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                {summary.operatorCount} operator
                {summary.operatorCount === 1 ? '' : 's'} •{' '}
                <span className="text-emerald-600 font-medium">
                  {summary.paidCount} paid ({formatCurrency(summary.paidGgrFee)})
                </span>{' '}
                •{' '}
                <span className="text-amber-600 font-medium">
                  {summary.unpaidCount} unpaid ({formatCurrency(summary.unpaidGgrFee)})
                </span>{' '}
                • Operator Net:{' '}
                <span className="font-semibold text-slate-800">
                  {formatCurrency(summary.totalOperatorNet)}
                </span>
              </p>
            </div>

            <DataTable
              columns={columns}
              data={filteredSettlements}
              emptyMessage="No operators match the selected settlement filters."
            />
          </div>
        </div>
      )}
    </>
  )
}

export default SettlementReport
