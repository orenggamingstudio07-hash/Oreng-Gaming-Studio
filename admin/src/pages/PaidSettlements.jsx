import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BadgeDollarSign,
  BarChart3,
  Calendar,
  CheckCircle2,
  DollarSign,
  Download,
  Loader2,
  ReceiptText,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import {
  getOperators,
  getSettlementHistory,
  updateSettlementStatus,
} from '../api/axios'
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
import {
  SETTLEMENT_CYCLES,
  formatSettlementCycle,
  getSettlementCycleMeta,
} from '../utils/settlementCycles'

const PAYMENT_FILTER_OPTIONS = [
  { value: 'paid', label: 'Paid Cycles' },
  { value: 'all', label: 'All Saved Cycles' },
  { value: 'unpaid', label: 'Marked Unpaid' },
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

const formatDateTime = (iso) => {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function PaidSettlements() {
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
  const [paymentStatus, setPaymentStatus] = useState(
    searchParams.get('paymentStatus') || 'paid'
  )
  const [settlementCycle, setSettlementCycle] = useState(
    searchParams.get('cycle') || ''
  )
  const [operatorId, setOperatorId] = useState(
    searchParams.get('operatorId') || ''
  )
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '')
  const [preset, setPreset] = useState(initialPreset)
  const [from, setFrom] = useState(initialFrom)
  const [to, setTo] = useState(initialTo)
  const [loading, setLoading] = useState(true)
  const [updatingKey, setUpdatingKey] = useState('')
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

  const fetchHistory = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { paymentStatus }
      if (settlementCycle) params.settlementCycle = settlementCycle
      if (operatorId) params.operatorId = operatorId
      if (searchQuery.trim()) params.q = searchQuery.trim()
      if (activeRange.fromDate && !Number.isNaN(activeRange.fromDate.getTime())) {
        params.from = activeRange.fromDate.toISOString()
      }
      if (activeRange.toDate && !Number.isNaN(activeRange.toDate.getTime())) {
        params.to = activeRange.toDate.toISOString()
      }

      const { data: response } = await getSettlementHistory(params)
      setData(response)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to load paid settlements'
      )
    } finally {
      setLoading(false)
    }
  }, [paymentStatus, settlementCycle, operatorId, searchQuery, activeRange])

  useEffect(() => {
    const params = new URLSearchParams()
    if (paymentStatus !== 'paid') params.set('paymentStatus', paymentStatus)
    if (settlementCycle) params.set('cycle', settlementCycle)
    if (operatorId) params.set('operatorId', operatorId)
    if (searchQuery.trim()) params.set('q', searchQuery.trim())
    if (preset !== 'all') params.set('preset', preset)
    if (preset === 'custom') {
      if (from) params.set('from', from)
      if (to) params.set('to', to)
    }
    setSearchParams(params, { replace: true })

    const timer = setTimeout(() => {
      fetchHistory()
    }, 150)
    return () => clearTimeout(timer)
  }, [
    paymentStatus,
    settlementCycle,
    operatorId,
    searchQuery,
    preset,
    from,
    to,
    fetchHistory,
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
    setPaymentStatus('paid')
    setSettlementCycle('')
    setOperatorId('')
    setSearchQuery('')
    setPreset('all')
    setFrom('')
    setTo('')
  }

  const handleToggleStatus = useCallback(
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
        await fetchHistory()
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
    [fetchHistory]
  )

  const settlements = Array.isArray(data?.settlements) ? data.settlements : []
  const summary = data?.summary || {
    count: 0,
    totalGgr: 0,
    totalGgrFee: 0,
    totalOperatorNet: 0,
  }

  const handleExportCsv = () => {
    const headers = [
      'Operator Name',
      'Partner Code',
      'Settlement Cycle',
      'Settlement Window',
      'Period Key',
      'GGR (INR)',
      'GGR Rate (%)',
      'Settlement Revenue / Fee (INR)',
      'Operator Net (INR)',
      'Cycle Status',
      'Paid On',
      'Paid By',
    ]

    const rows = settlements.map((row) => [
      row.operatorName || row.operatorId,
      row.operatorId,
      formatSettlementCycle(row.settlementCycle),
      formatWindowDates(row.periodStart, row.periodEnd),
      row.periodKey,
      Number(row.ggr ?? 0).toFixed(2),
      Number(row.ggrRate ?? 0).toFixed(2),
      Number(row.ggrFee ?? 0).toFixed(2),
      Number(row.operatorNet ?? 0).toFixed(2),
      row.paymentStatus === 'paid' ? 'Paid' : 'Unpaid',
      row.paidAt ? formatDateTime(row.paidAt) : '',
      row.paidBy || '',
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
    a.download = `paid-settlements-${dateStamp}.csv`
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
        key: 'settlementCycle',
        label: 'Cycle',
        render: (row) => {
          const meta = getSettlementCycleMeta(row.settlementCycle)
          return (
            <span
              title={meta?.description || ''}
              className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
            >
              {row.settlementCycle === 'custom'
                ? 'Custom'
                : formatSettlementCycle(row.settlementCycle)}
            </span>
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
            <p className="text-[11px] font-mono text-slate-400">
              {row.periodKey}
            </p>
          </div>
        ),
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
        label: 'Paid Revenue (Fee)',
        className: 'text-right',
        render: (row) => (
          <span className="font-semibold text-emerald-600">
            {formatCurrency(row.ggrFee ?? 0)}
          </span>
        ),
      },
      {
        key: 'operatorNet',
        label: 'Operator Net',
        className: 'text-right',
        render: (row) => (
          <span className="font-medium text-slate-800">
            {formatCurrency(row.operatorNet ?? 0)}
          </span>
        ),
      },
      {
        key: 'paymentStatus',
        label: 'Cycle Status',
        render: (row) => <StatusBadge status={row.paymentStatus || 'unpaid'} />,
      },
      {
        key: 'paidAt',
        label: 'Settled On / By',
        render: (row) => (
          <div>
            <p className="text-xs text-slate-700">{formatDateTime(row.paidAt)}</p>
            {row.paidBy && (
              <p className="text-[11px] text-slate-400">By {row.paidBy}</p>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        label: 'Actions',
        className: 'text-right',
        render: (row) => {
          const rowKey = `${row.operatorId}::${row.periodKey}`
          const isUpdating = updatingKey === rowKey
          const isPaid = row.paymentStatus === 'paid'
          const rangeQuery = [
            row.periodStart
              ? `from=${encodeURIComponent(row.periodStart)}`
              : '',
            row.periodEnd ? `to=${encodeURIComponent(row.periodEnd)}` : '',
          ]
            .filter(Boolean)
            .join('&')
          const suffix = rangeQuery ? `&${rangeQuery}` : ''

          return (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                disabled={isUpdating}
                onClick={(e) => {
                  e.stopPropagation()
                  handleToggleStatus(row)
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
                title="View Session Stats for this cycle"
                className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200"
              >
                <BarChart3 className="w-3.5 h-3.5" />
              </Link>
              <Link
                to={`/rounds?operatorId=${encodeURIComponent(row.operatorId)}${suffix}`}
                title="View Rounds for this cycle"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 border border-transparent hover:border-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </Link>
            </div>
          )
        },
      },
    ],
    [updatingKey, handleToggleStatus]
  )

  const hasFilters = Boolean(
    paymentStatus !== 'paid' ||
      settlementCycle ||
      operatorId ||
      searchQuery.trim() ||
      preset !== 'all'
  )

  return (
    <>
      <PageHeader
        title="Paid Settlements"
        description="Ledger of settled GGR cycles and collected platform revenue across operators"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/settlements"
              className="inline-flex items-center gap-2 bg-white border border-slate-200 hover:border-indigo-200 hover:text-indigo-600 text-slate-700 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
            >
              Settlement Schedule
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || !settlements.length}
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
            aria-label="Paid date range presets"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="paid-settlements-search"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Search
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="paid-settlements-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Operator, period, admin..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="paid-settlements-operator"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Operator
            </label>
            <select
              id="paid-settlements-operator"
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
              htmlFor="paid-settlements-cycle"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Settlement Cycle
            </label>
            <select
              id="paid-settlements-cycle"
              value={settlementCycle}
              onChange={(e) => setSettlementCycle(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              <option value="">All Cycles</option>
              {SETTLEMENT_CYCLES.map((cycle) => (
                <option key={cycle.value} value={cycle.value}>
                  {cycle.label}
                </option>
              ))}
              <option value="custom">Custom</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="paid-settlements-status"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Cycle Status
            </label>
            <select
              id="paid-settlements-status"
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
            >
              {PAYMENT_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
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
                htmlFor="paid-settlements-from"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                From
              </label>
              <input
                id="paid-settlements-from"
                type="datetime-local"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
              />
            </div>

            <div>
              <label
                htmlFor="paid-settlements-to"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                To
              </label>
              <input
                id="paid-settlements-to"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              title="Settled Cycles"
              value={summary.count ?? 0}
              icon={ReceiptText}
              color="#6366f1"
            />
            <StatCard
              title="Total Revenue (Paid Fees)"
              value={formatCurrency(summary.totalGgrFee ?? 0)}
              tone="win"
              icon={BadgeDollarSign}
              color="#059669"
            />
            <StatCard
              title="Cycle GGR"
              value={formatCurrency(summary.totalGgr ?? 0)}
              icon={DollarSign}
              color="#22c55e"
            />
            <StatCard
              title="Operator Net"
              value={formatCurrency(summary.totalOperatorNet ?? 0)}
              icon={Wallet}
              color="#4f46e5"
            />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Settled Cycles
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                {settlements.length} record{settlements.length === 1 ? '' : 's'}
              </span>
            </div>

            <DataTable
              columns={columns}
              data={settlements}
              emptyMessage="No settlement records match the selected filters."
            />
          </div>
        </div>
      )}
    </>
  )
}

export default PaidSettlements
