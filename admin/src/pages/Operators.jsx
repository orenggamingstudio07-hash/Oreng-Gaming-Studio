import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { deleteOperator, getOperators } from '../api/axios'
import ConfirmDialog from '../components/ConfirmDialog'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { formatSettlementCycle, getSettlementCycleMeta } from '../utils/settlementCycles'

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
]

function Operators() {
  const [operators, setOperators] = useState([])
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fetchOperators = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = statusFilter ? { status: statusFilter } : undefined
      const { data } = await getOperators(params)
      setOperators(data.operators || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load operators')
    } finally {
      setLoading(false)
    }
  }, [statusFilter])

  useEffect(() => {
    fetchOperators()
  }, [fetchOperators])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteOperator(deleteTarget._id)
      setOperators((prev) => prev.filter((op) => op._id !== deleteTarget._id))
      setDeleteTarget(null)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete operator')
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'operator_name',
      label: 'Operator',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.operator_name}</p>
          <p className="text-xs font-mono text-slate-500">{row.partner_code}</p>
        </div>
      ),
    },
    {
      key: 'allowed_currencies',
      label: 'Currencies',
      render: (row) => {
        const list = row.allowed_currencies || []
        if (!list.length) return <span className="text-slate-400">—</span>
        return (
          <div className="flex flex-wrap gap-1">
            {list.slice(0, 4).map((currency) => (
              <span
                key={currency}
                className="inline-flex px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200"
              >
                {currency}
              </span>
            ))}
            {list.length > 4 && (
              <span className="text-xs text-slate-400 self-center">
                +{list.length - 4}
              </span>
            )}
          </div>
        )
      },
    },
    {
      key: 'allowed_callback_domains',
      label: 'Callback Domains',
      render: (row) => {
        const domains = row.allowed_callback_domains || []
        if (!domains.length) return <span className="text-slate-400">—</span>
        return (
          <div className="max-w-[220px]">
            <p className="text-xs font-mono text-slate-700 truncate" title={domains.join(', ')}>
              {domains[0]}
            </p>
            {domains.length > 1 && (
              <p className="text-xs text-slate-400">
                +{domains.length - 1} more
              </p>
            )}
          </div>
        )
      },
    },
    {
      key: 'ip_whitelist',
      label: 'IP Whitelist',
      render: (row) => {
        const ips = row.ip_whitelist || []
        if (!ips.length) return <span className="text-slate-400">Any</span>
        return (
          <div className="max-w-[160px]">
            <p className="text-xs font-mono text-slate-700 truncate" title={ips.join(', ')}>
              {ips[0]}
            </p>
            {ips.length > 1 && (
              <p className="text-xs text-slate-400">+{ips.length - 1} more</p>
            )}
          </div>
        )
      },
    },
    {
      key: 'ggr',
      label: 'GGR (%)',
      render: (row) => (
        <span className="font-medium text-slate-700">
          {Number(row.ggr ?? 0).toFixed(2).replace(/\.00$/, '')}%
        </span>
      ),
    },
    {
      key: 'settlement_cycle',
      label: 'Settlement',
      render: (row) => {
        const meta = getSettlementCycleMeta(row.settlement_cycle)
        return (
          <span
            title={meta?.description || ''}
            className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
          >
            {formatSettlementCycle(row.settlement_cycle)}
          </span>
        )
      },
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (row) =>
        row.createdAt
          ? new Date(row.createdAt).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '—',
    },
    {
      key: 'actions',
      label: 'Actions',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Link
            to={`/operators/${row._id}/edit`}
            title="Edit"
            className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-colors"
          >
            <Pencil className="w-4 h-4" />
          </Link>
          <button
            type="button"
            title="Delete"
            onClick={() => setDeleteTarget(row)}
            className="p-2 rounded-lg text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Operators"
        description="Manage partner operators, API credentials, allowed currencies, callback domains, and IP whitelists"
        action={
          <Link
            to="/operators/add"
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Operator
          </Link>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700 focus:outline-none focus:border-indigo-500"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value || 'all'} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="text-sm text-slate-500">
          {operators.length} operator{operators.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div className="mb-4 p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <DataTable
          columns={columns}
          data={operators}
          emptyMessage="No operators found. Add your first operator."
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Operator"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.operator_name}" (${deleteTarget.partner_code})? This action cannot be undone.`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  )
}

export default Operators
