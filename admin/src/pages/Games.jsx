import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Monitor, Pencil, Plus, Radio, RotateCcw, Search, Trash2, X } from 'lucide-react'
import { deleteGame, getGames } from '../api/axios'
import ConfirmDialog from '../components/ConfirmDialog'
import DataTable from '../components/DataTable'
import GameImage from '../components/GameImage'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'

const CATEGORY_OPTIONS = [
  { value: 'CARD', label: 'Card' },
  { value: 'BOARD', label: 'Board' },
  { value: 'CASUAL', label: 'Casual' },
  { value: 'SLOT', label: 'Slot' },
  { value: 'LIVE', label: 'Live' },
  { value: 'TABLE', label: 'Table' },
  { value: 'OTHER', label: 'Other' },
]

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
]

function Games() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '')
  const categoryFilter = searchParams.get('category') || ''
  const statusFilter = searchParams.get('status') || ''
  const featuredFilter = searchParams.get('featured') || ''

  const [games, setGames] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const updateFilterParam = (key, value) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) {
          next.set(key, value)
        } else {
          next.delete(key)
        }
        return next
      },
      { replace: true }
    )
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim()
      const current = searchParams.get('q') || ''
      if (trimmed === current) return
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (trimmed) {
            next.set('q', trimmed)
          } else {
            next.delete('q')
          }
          return next
        },
        { replace: true }
      )
    }, 250)

    return () => clearTimeout(timer)
  }, [searchInput, searchParams, setSearchParams])

  const hasActiveFilters = Boolean(
    searchInput.trim() || categoryFilter || statusFilter || featuredFilter
  )

  const handleResetFilters = () => {
    setSearchInput('')
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('q')
        next.delete('category')
        next.delete('status')
        next.delete('featured')
        return next
      },
      { replace: true }
    )
  }

  const filteredGames = useMemo(() => {
    const normalizedQuery = searchInput.trim().toLowerCase()

    return games.filter((game) => {
      if (categoryFilter && game.category !== categoryFilter) {
        return false
      }
      if (statusFilter && game.status !== statusFilter) {
        return false
      }
      if (featuredFilter === 'featured' && !game.isFeatured) {
        return false
      }
      if (featuredFilter === 'standard' && game.isFeatured) {
        return false
      }
      if (normalizedQuery) {
        const matchesName = (game.name || '').toLowerCase().includes(normalizedQuery)
        const matchesCode = (game.code ?? '').toString().toLowerCase().includes(normalizedQuery)
        const matchesSlug = (game.slug || '').toLowerCase().includes(normalizedQuery)
        const matchesCategory = (game.category || '').toLowerCase().includes(normalizedQuery)
        const matchesTags =
          Array.isArray(game.tags) &&
          game.tags.some((tag) => String(tag).toLowerCase().includes(normalizedQuery))

        if (!matchesName && !matchesCode && !matchesSlug && !matchesCategory && !matchesTags) {
          return false
        }
      }
      return true
    })
  }, [games, searchInput, categoryFilter, statusFilter, featuredFilter])

  const fetchGames = async () => {
    try {
      const { data } = await getGames()
      setGames(data.games || [])
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load games')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchGames()
  }, [])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError('')
    try {
      await deleteGame(deleteTarget._id)
      setGames((prev) => prev.filter((g) => g._id !== deleteTarget._id))
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'Failed to delete game')
    } finally {
      setDeleting(false)
    }
  }

  const columns = [
    {
      key: 'image',
      label: 'Image',
      render: (row) => <GameImage game={row} size="md" />,
    },
    {
      key: 'name',
      label: 'Game',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-400">{row.code}</p>
        </div>
      ),
    },
    { key: 'category', label: 'Category' },
    { key: 'version', label: 'Version' },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'isFeatured',
      label: 'Featured',
      render: (row) => (row.isFeatured ? 'Yes' : 'No'),
    },
    {
      key: 'minBet',
      label: 'Min Bet',
      render: (row) => `₹${row.minBet}`,
    },
    {
      key: 'maxBet',
      label: 'Max Bet',
      render: (row) => `₹${row.maxBet?.toLocaleString('en-IN')}`,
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
            to={`/games-admin?gameId=${encodeURIComponent(row._id)}`}
            title="Open game admin panel"
            className="p-2 rounded-lg text-sky-600 hover:bg-sky-50 border border-transparent hover:border-sky-200 transition-colors"
          >
            <Monitor className="w-4 h-4" />
          </Link>
          <Link
            to={`/sessions?gameCode=${encodeURIComponent(row.code)}`}
            title="View sessions"
            className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-colors"
          >
            <Radio className="w-4 h-4" />
          </Link>
          <Link
            to={`/games/${row._id}/edit`}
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

  if (loading) return <LoadingSpinner />
  if (error) {
    return <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600">{error}</div>
  }

  return (
    <>
      <PageHeader
        title="Games"
        description="Manage your game catalog and launch settings"
        action={
          <Link
            to="/games/add"
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Game
          </Link>
        }
      />

      {deleteError && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {deleteError}
        </div>
      )}

      <search className="block mb-5 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <form
          onSubmit={(e) => {
            if (e.nativeEvent?.isComposing) return
            e.preventDefault()
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2 lg:col-span-5">
              <label
                htmlFor="games-search"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Search games
              </label>
              <div className="relative">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="games-search"
                  name="q"
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Name, code, slug, or tag"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl pl-9 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-1"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="games-category"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Category
              </label>
              <select
                id="games-category"
                name="category"
                value={categoryFilter}
                onChange={(e) => updateFilterParam('category', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <option value="">All categories</option>
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="games-status"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Status
              </label>
              <select
                id="games-status"
                name="status"
                value={statusFilter}
                onChange={(e) => updateFilterParam('status', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <option value="">All statuses</option>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="games-featured"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Featured
              </label>
              <select
                id="games-featured"
                name="featured"
                value={featuredFilter}
                onChange={(e) => updateFilterParam('featured', e.target.value)}
                className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <option value="">All games</option>
                <option value="featured">Featured only</option>
                <option value="standard">Standard only</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <p className="text-xs text-slate-500 tabular-nums">
              Showing <span className="font-semibold text-slate-700">{filteredGames.length}</span> of{' '}
              <span className="font-semibold text-slate-700">{games.length}</span>{' '}
              {games.length === 1 ? 'game' : 'games'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        </form>
      </search>

      <DataTable
        columns={columns}
        data={filteredGames}
        emptyMessage={
          hasActiveFilters
            ? 'No games match your current search or filters.'
            : 'No games found. Add your first game.'
        }
        onRowClick={(row) => navigate(`/games/${row._id}`)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Game"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError('')
        }}
      />
    </>
  )
}

export default Games
