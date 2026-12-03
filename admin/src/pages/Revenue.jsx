import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Building2,
  Calendar,
  CreditCard,
  DollarSign,
  Percent,
  X,
} from 'lucide-react'
import { getOperators, getRevenue } from '../api/axios'
import { formatCurrency } from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import RevenueChart from '../components/RevenueChart'
import StatCard from '../components/StatCard'
import StatusBadge from '../components/StatusBadge'
import TopGamesChart from '../components/TopGamesChart'
import {
  DATE_PRESETS,
  formatRangeLabel,
  getPresetDateRange,
  toDatetimeLocalValue,
} from '../utils/datePresets'

function Revenue() {
  const [data, setData] = useState(null)
  const [operators, setOperators] = useState([])
  const [operatorId, setOperatorId] = useState('')
  const [preset, setPreset] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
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

  const fetchRevenue = useCallback(async () => {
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
      setError(err.response?.data?.message || 'Failed to load revenue data')
    } finally {
      setLoading(false)
    }
  }, [operatorId, activeRange])

  useEffect(() => {
    fetchRevenue()
  }, [fetchRevenue])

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
    setPreset('all')
    setFrom('')
    setTo('')
  }

  const operatorColumns = useMemo(
    () => [
      {
        key: 'operatorName',
        label: 'Operator',
        render: (row) => (
          <div>
            <p className="font-medium text-slate-900">{row.operatorName || row.operatorId}</p>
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
        render: (row) => formatCurrency(row.totalBet),
      },
      {
        key: 'totalPayout',
        label: 'Total Payouts',
        render: (row) => formatCurrency(row.totalPayout),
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
        label: 'Revenue (GGR)',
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
            {Number(row.ggrRate ?? 0).toFixed(2).replace(/\.00$/, '')}%
          </span>
        ),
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
    ],
    []
  )

  const stats = data?.stats || {
    totalRevenue: 0,
    totalBet: 0,
    totalPayout: 0,
    totalRounds: 0,
    activeOperators: 0,
    rtp: 0,
    monthlyGrowth: 0,
    trends: { totalRevenue: 0 },
  }
  const byOperator = data?.byOperator || []
  const hasFilters = Boolean(operatorId || preset !== 'all')

  return (
    <>
      <PageHeader
        title="GGR Revenue"
        description="Combined revenue (GGR = Bets − Payouts) across all operators and games"
      />

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end pt-3 border-t border-slate-100">
          <div>
            <label htmlFor="revenue-operator" className="block text-xs font-medium text-slate-500 mb-1">
              Operator Scope
            </label>
            <select
              id="revenue-operator"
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

          {preset === 'custom' && (
            <>
              <div>
                <label htmlFor="revenue-from" className="block text-xs font-medium text-slate-500 mb-1">
                  From
                </label>
                <input
                  id="revenue-from"
                  type="datetime-local"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
                />
              </div>

              <div>
                <label htmlFor="revenue-to" className="block text-xs font-medium text-slate-500 mb-1">
                  To
                </label>
                <input
                  id="revenue-to"
                  type="datetime-local"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700"
                />
              </div>
            </>
          )}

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
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            <StatCard
              title={operatorId ? 'Operator Revenue (GGR)' : 'Combined Revenue (GGR)'}
              value={formatCurrency(stats.totalRevenue)}
              tone={
                stats.totalRevenue > 0
                  ? 'win'
                  : stats.totalRevenue < 0
                    ? 'loss'
                    : 'default'
              }
              trend={stats.trends?.totalRevenue}
              icon={DollarSign}
              color={stats.totalRevenue >= 0 ? '#16a34a' : '#dc2626'}
            />
            <StatCard
              title="Total Bets"
              value={formatCurrency(stats.totalBet)}
              icon={CreditCard}
              color="#6366f1"
            />
            <StatCard
              title="Total Payouts"
              value={formatCurrency(stats.totalPayout)}
              icon={ArrowUpRight}
              color="#3b82f6"
            />
            <StatCard
              title="Actual RTP"
              value={`${Number(stats.rtp ?? 0).toFixed(2)}%`}
              icon={Percent}
              color="#8b5cf6"
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
            <div className="xl:col-span-2">
              <RevenueChart data={data?.revenueChart} />
            </div>
            <TopGamesChart games={data?.topGames} />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900">
                  Operator Revenue Breakdown
                </h3>
              </div>
              <p className="text-sm text-slate-600">
                Combined ({byOperator.length} operator{byOperator.length === 1 ? '' : 's'},{' '}
                {(stats.totalRounds ?? 0).toLocaleString('en-IN')} rounds):{' '}
                <span
                  className={`font-semibold ${
                    stats.totalRevenue >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatCurrency(stats.totalRevenue)}
                </span>
                {' '}• GGR Fee:{' '}
                <span className="font-semibold text-indigo-600">
                  {formatCurrency(stats.totalGgrAmount ?? 0)}
                </span>
              </p>
            </div>

            <DataTable
              columns={operatorColumns}
              data={byOperator}
              emptyMessage="No operator revenue recorded yet."
            />
          </div>
        </>
      )}
    </>
  )
}

export default Revenue
