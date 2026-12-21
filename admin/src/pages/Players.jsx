import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, History, Search } from 'lucide-react'
import { getOperators, getPlayers } from '../api/axios'
import { formatCurrency } from '../api/sessions'
import DataTable from '../components/DataTable'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'

function Players() {
  const navigate = useNavigate()
  const [players, setPlayers] = useState([])
  const [operators, setOperators] = useState([])
  const [operatorId, setOperatorId] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchPlayers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {}
      if (operatorId) params.operatorId = operatorId
      if (search.trim()) params.search = search.trim()

      const { data } = await getPlayers(params)
      setPlayers(data.players || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load players')
    } finally {
      setLoading(false)
    }
  }, [operatorId, search])

  useEffect(() => {
    getOperators()
      .then(({ data }) => setOperators(data.operators || []))
      .catch(() => setOperators([]))
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPlayers()
    }, 200)
    return () => clearTimeout(timer)
  }, [fetchPlayers])

  const columns = [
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
            <p className="text-xs text-slate-400 font-mono">{row.id}</p>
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
    { key: 'game', label: 'Last Game' },
    {
      key: 'totalSessions',
      label: 'Sessions / Rounds',
      render: (row) => (
        <span className="text-slate-700">
          {row.totalSessions ?? 0} / {row.totalRounds ?? 0}
        </span>
      ),
    },
    {
      key: 'betsWins',
      label: 'Total Bet / Win',
      render: (row) => (
        <div className="text-xs tabular-nums">
          <p className="font-medium text-slate-900">
            Bet: {formatCurrency(row.totalBet ?? 0, row.currency || 'INR')}
          </p>
          <p className="text-emerald-700 font-medium">
            Win: {formatCurrency(row.totalPayout ?? 0, row.currency || 'INR')}
          </p>
        </div>
      ),
    },
    {
      key: 'balance',
      label: 'Last Balance',
      render: (row) =>
        row.hasBalance
          ? formatCurrency(row.balance, row.currency || 'INR')
          : '—',
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'joined',
      label: 'Joined',
      render: (row) =>
        row.joinedAt
          ? new Date(row.joinedAt).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : row.joined || '—',
    },
    {
      key: 'actions',
      label: 'Actions',
      className: 'text-right',
      render: (row) => (
        <div
          className="flex items-center justify-end gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <Link
            to={`/player-history?playerKey=${encodeURIComponent(row.playerKey || row.id)}&operatorId=${encodeURIComponent(row.operator || '')}`}
            title="View bets & winning history"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-xs font-medium transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            History
          </Link>
          {row.lastSessionId && (
            <Link
              to={`/sessions/${row.lastSessionId}`}
              title="View latest session"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-700 p-1.5 rounded-lg hover:bg-slate-100"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Players"
        description="View and manage registered players across all operators"
      />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by username or player ID..."
            className="w-full bg-white border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-sm text-slate-800 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <select
          value={operatorId}
          onChange={(e) => setOperatorId(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-sm text-slate-700 focus:outline-none focus:border-indigo-500"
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

        <span className="ml-auto text-sm text-slate-500">
          {players.length} player{players.length === 1 ? '' : 's'}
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
          data={players}
          emptyMessage="No players registered yet."
          onRowClick={(row) =>
            navigate(
              `/player-history?playerKey=${encodeURIComponent(row.playerKey || row.id)}&operatorId=${encodeURIComponent(row.operator || '')}`
            )
          }
        />
      )}
    </>
  )
}

export default Players
