import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  AppWindow,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import {
  createGamesAdmin,
  deleteGamesAdmin,
  getGames,
  getGamesAdmins,
  launchGamesAdmin,
  updateGamesAdmin,
} from '../api/axios'
import ConfirmDialog from '../components/ConfirmDialog'
import DataTable from '../components/DataTable'
import GameImage from '../components/GameImage'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'

const ENVIRONMENT_OPTIONS = [
  { value: 'PRODUCTION', label: 'Production' },
  { value: 'STAGING', label: 'Staging' },
  { value: 'DEVELOPMENT', label: 'Development' },
  { value: 'OTHER', label: 'Other' },
]

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
]

const EMBED_MODE_OPTIONS = [
  { value: 'IFRAME', label: 'Embedded Iframe (Default)' },
  { value: 'NEW_TAB', label: 'Prefer New Browser Tab' },
]

const ENVIRONMENT_BADGE_STYLES = {
  PRODUCTION: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  STAGING: 'bg-amber-50 text-amber-700 border-amber-200',
  DEVELOPMENT: 'bg-sky-50 text-sky-700 border-sky-200',
  OTHER: 'bg-slate-100 text-slate-700 border-slate-200',
}

function createEmptyForm(presetGame = null) {
  return {
    game: presetGame?._id || '',
    title: presetGame ? `${presetGame.name} Admin` : '',
    gameCode: presetGame?.code || '',
    adminUrl: '',
    loginUrl: '',
    username: '',
    email: '',
    password: '',
    clearPassword: false,
    apiKey: '',
    clearApiKey: false,
    environment: 'PRODUCTION',
    status: 'ACTIVE',
    embedMode: 'IFRAME',
    notes: '',
  }
}

function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return ''
  try {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return ''
  } catch {
    return ''
  }
}

function formatDateTime(value) {
  if (!value) return 'Never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function GameAdmins() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '')
  const environmentFilter = searchParams.get('environment') || ''
  const statusFilter = searchParams.get('status') || ''
  const launchParam = searchParams.get('launch') || ''
  const gameIdParam = searchParams.get('gameId') || ''

  const [entries, setEntries] = useState([])
  const [games, setGames] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')

  // Modal create/edit state
  const dialogRef = useRef(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [form, setForm] = useState(() => createEmptyForm())
  const [showFormPassword, setShowFormPassword] = useState(false)
  const [showFormApiKey, setShowFormApiKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Iframe workspace state
  const [activeLaunch, setActiveLaunch] = useState(null)
  const [launchingId, setLaunchingId] = useState('')
  const [iframeKey, setIframeKey] = useState(1)
  const [urlMode, setUrlMode] = useState('admin') // 'admin' | 'login'
  const [iframeExpanded, setIframeExpanded] = useState(false)
  const [revealPassword, setRevealPassword] = useState(false)
  const [revealApiKey, setRevealApiKey] = useState(false)
  const [copiedField, setCopiedField] = useState('')

  useEffect(() => {
    let active = true

    async function loadData() {
      try {
        const [adminsRes, gamesRes] = await Promise.all([getGamesAdmins(), getGames()])
        if (!active) return

        const loadedEntries = adminsRes.data.gamesAdmins || []
        const loadedGames = gamesRes.data.games || []
        setEntries(loadedEntries)
        setGames(loadedGames)

        if (launchParam) {
          try {
            const { data } = await launchGamesAdmin(launchParam)
            if (!active) return
            setActiveLaunch(data)
            setEntries((prev) =>
              prev.map((item) => (item._id === data.gamesAdmin._id ? data.gamesAdmin : item))
            )
            setIframeKey((k) => k + 1)
          } catch (launchErr) {
            if (active) {
              setActionError(
                launchErr.response?.data?.message || 'Failed to open requested game admin panel'
              )
            }
          }
        } else if (gameIdParam) {
          const matchingEntry =
            loadedEntries.find(
              (item) =>
                (item.game?._id === gameIdParam || item.gameCode === gameIdParam.toUpperCase()) &&
                item.status === 'ACTIVE'
            ) ||
            loadedEntries.find(
              (item) =>
                item.game?._id === gameIdParam || item.gameCode === gameIdParam.toUpperCase()
            )

          if (matchingEntry) {
            try {
              const { data } = await launchGamesAdmin(matchingEntry._id)
              if (!active) return
              setActiveLaunch(data)
              setEntries((prev) =>
                prev.map((item) => (item._id === data.gamesAdmin._id ? data.gamesAdmin : item))
              )
              setIframeKey((k) => k + 1)
              setSearchParams({ launch: data.gamesAdmin._id }, { replace: true })
            } catch (launchErr) {
              if (active) {
                setActionError(
                  launchErr.response?.data?.message || 'Failed to launch game admin panel'
                )
              }
            }
          } else {
            const linkedGame = loadedGames.find(
              (g) => g._id === gameIdParam || g.code === gameIdParam.toUpperCase()
            )
            if (linkedGame) {
              setEditingEntry(null)
              setForm(createEmptyForm(linkedGame))
              setShowFormPassword(false)
              setShowFormApiKey(false)
              setFormError('')
              setModalOpen(true)
            }
          }
        }
      } catch (err) {
        if (!active) return
        setError(err.response?.data?.message || 'Failed to load game admin panels')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadData()
    return () => {
      active = false
    }
    // Intentionally resolves initial deep links once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (loading || !launchParam) return
    if (activeLaunch?.gamesAdmin?._id === launchParam) return

    let active = true
    launchGamesAdmin(launchParam)
      .then(({ data }) => {
        if (!active) return
        setActiveLaunch(data)
        setEntries((prev) =>
          prev.map((item) => (item._id === data.gamesAdmin._id ? data.gamesAdmin : item))
        )
        setRevealPassword(false)
        setRevealApiKey(false)
        setUrlMode('admin')
        setIframeKey((k) => k + 1)
      })
      .catch((launchErr) => {
        if (active) {
          setActionError(
            launchErr.response?.data?.message || 'Failed to open requested game admin panel'
          )
        }
      })

    return () => {
      active = false
    }
  }, [loading, launchParam, activeLaunch])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (modalOpen && !dialog.open) {
      dialog.showModal()
    } else if (!modalOpen && dialog.open) {
      dialog.close()
    }
  }, [modalOpen])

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

  const openPanelInIframe = async (entryId, { updateUrlParam = true } = {}) => {
    setLaunchingId(entryId)
    setActionError('')

    try {
      const { data } = await launchGamesAdmin(entryId)
      setActiveLaunch(data)
      setEntries((prev) =>
        prev.map((item) => (item._id === data.gamesAdmin._id ? data.gamesAdmin : item))
      )
      setRevealPassword(false)
      setRevealApiKey(false)
      setUrlMode('admin')
      setIframeKey((k) => k + 1)

      if (updateUrlParam) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev)
            next.set('launch', entryId)
            next.delete('gameId')
            return next
          },
          { replace: true }
        )
      }
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to launch game admin panel')
    } finally {
      setLaunchingId('')
    }
  }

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

  const hasActiveFilters = Boolean(searchInput.trim() || environmentFilter || statusFilter)

  const handleResetFilters = () => {
    setSearchInput('')
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('q')
        next.delete('environment')
        next.delete('status')
        return next
      },
      { replace: true }
    )
  }

  const filteredEntries = useMemo(() => {
    const query = searchInput.trim().toLowerCase()

    return entries.filter((entry) => {
      if (environmentFilter && entry.environment !== environmentFilter) {
        return false
      }
      if (statusFilter && entry.status !== statusFilter) {
        return false
      }
      if (query) {
        const haystacks = [
          entry.title,
          entry.gameCode,
          entry.game?.name,
          entry.game?.code,
          entry.adminUrl,
          entry.username,
          entry.email,
          entry.notes,
        ]
        if (!haystacks.some((val) => String(val || '').toLowerCase().includes(query))) {
          return false
        }
      }
      return true
    })
  }, [entries, searchInput, environmentFilter, statusFilter])

  const openCreateModal = () => {
    setEditingEntry(null)
    setForm(createEmptyForm())
    setShowFormPassword(false)
    setShowFormApiKey(false)
    setFormError('')
    setModalOpen(true)
  }

  const openEditModal = (entry) => {
    setEditingEntry(entry)
    setForm({
      game: entry.game?._id || '',
      title: entry.title || '',
      gameCode: entry.gameCode || entry.game?.code || '',
      adminUrl: entry.adminUrl || '',
      loginUrl: entry.loginUrl || '',
      username: entry.username || '',
      email: entry.email || '',
      password: '',
      clearPassword: false,
      apiKey: '',
      clearApiKey: false,
      environment: entry.environment || 'PRODUCTION',
      status: entry.status || 'ACTIVE',
      embedMode: entry.embedMode || 'IFRAME',
      notes: entry.notes || '',
    })
    setShowFormPassword(false)
    setShowFormApiKey(false)
    setFormError('')
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    setEditingEntry(null)
    setFormError('')
  }

  const handleFormChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm((prev) => {
      const next = {
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      }

      if (name === 'game') {
        const selected = games.find((g) => g._id === value)
        if (selected) {
          next.gameCode = selected.code
          if (!editingEntry || !prev.title.trim()) {
            next.title = `${selected.name} Admin`
          }
        } else if (!editingEntry) {
          next.gameCode = ''
        }
      }

      if (name === 'password' && value.length > 0) {
        next.clearPassword = false
      }
      if (name === 'apiKey' && value.length > 0) {
        next.clearApiKey = false
      }

      return next
    })
    setFormError('')
  }

  const handleSaveEntry = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    setSaving(true)
    setFormError('')

    try {
      const validatedAdminUrl = isSafeHttpUrl(form.adminUrl)
      if (!validatedAdminUrl) {
        setFormError('Admin URL must start with http:// or https://')
        setSaving(false)
        return
      }

      const trimmedLoginUrl = form.loginUrl.trim()
      if (trimmedLoginUrl && !isSafeHttpUrl(trimmedLoginUrl)) {
        setFormError('Login URL must start with http:// or https://')
        setSaving(false)
        return
      }

      const payload = {
        game: form.game || null,
        title: form.title.trim(),
        gameCode: form.gameCode.trim().toUpperCase(),
        adminUrl: validatedAdminUrl,
        loginUrl: trimmedLoginUrl,
        username: form.username.trim(),
        email: form.email.trim(),
        environment: form.environment,
        status: form.status,
        embedMode: form.embedMode,
        notes: form.notes.trim(),
      }

      if (editingEntry) {
        if (form.clearPassword) {
          payload.clearPassword = true
        } else if (form.password) {
          payload.password = form.password
        }

        if (form.clearApiKey) {
          payload.clearApiKey = true
        } else if (form.apiKey) {
          payload.apiKey = form.apiKey
        }

        const { data } = await updateGamesAdmin(editingEntry._id, payload)
        setEntries((prev) =>
          prev.map((item) => (item._id === data.gamesAdmin._id ? data.gamesAdmin : item))
        )

        if (activeLaunch?.gamesAdmin?._id === data.gamesAdmin._id) {
          await openPanelInIframe(data.gamesAdmin._id, { updateUrlParam: false })
        }
      } else {
        if (form.password) payload.password = form.password
        if (form.apiKey) payload.apiKey = form.apiKey

        const { data } = await createGamesAdmin(payload)
        setEntries((prev) => [data.gamesAdmin, ...prev])
      }

      closeModal()
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save game admin panel')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setActionError('')

    try {
      await deleteGamesAdmin(deleteTarget._id)
      setEntries((prev) => prev.filter((item) => item._id !== deleteTarget._id))
      if (activeLaunch?.gamesAdmin?._id === deleteTarget._id) {
        closeIframeWorkspace()
      }
      setDeleteTarget(null)
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to delete game admin configuration')
    } finally {
      setDeleting(false)
    }
  }

  const closeIframeWorkspace = () => {
    setActiveLaunch(null)
    setIframeExpanded(false)
    setRevealPassword(false)
    setRevealApiKey(false)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('launch')
        next.delete('gameId')
        return next
      },
      { replace: true }
    )
  }

  const handleCopy = async (text, fieldKey) => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedField(fieldKey)
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? '' : prev))
      }, 2000)
    } catch {
      setActionError('Clipboard permission denied. Please copy manually.')
    }
  }

  const activePanel =
    launchParam && activeLaunch?.gamesAdmin?._id === launchParam ? activeLaunch : null

  const activeIframeUrl = useMemo(() => {
    if (!activePanel?.gamesAdmin) return ''
    const chosen =
      urlMode === 'login' && activePanel.loginUrl
        ? activePanel.loginUrl
        : activePanel.launchUrl || activePanel.gamesAdmin.adminUrl
    return isSafeHttpUrl(chosen)
  }, [activePanel, urlMode])

  const columns = [
    {
      key: 'title',
      label: 'Game Admin',
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.game ? (
            <GameImage game={row.game} size="md" />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
              <AppWindow className="w-5 h-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-medium text-slate-900 truncate">{row.title}</p>
            <p className="text-xs text-slate-500 truncate">
              {row.game?.name ? `${row.game.name} (${row.game.code})` : row.gameCode || 'Standalone'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'environment',
      label: 'Env',
      render: (row) => (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
            ENVIRONMENT_BADGE_STYLES[row.environment] || ENVIRONMENT_BADGE_STYLES.OTHER
          }`}
        >
          {row.environment}
        </span>
      ),
    },
    {
      key: 'adminUrl',
      label: 'Admin URL',
      render: (row) => (
        <span className="text-xs font-mono text-slate-600 break-all line-clamp-2 max-w-[240px]">
          {row.adminUrl}
        </span>
      ),
    },
    {
      key: 'credentials',
      label: 'Credentials',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <p className="font-medium text-slate-800 truncate max-w-[180px]">
            {row.username || row.email || <span className="text-slate-400">No username/email</span>}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {row.hasPassword && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium">
                <KeyRound className="w-3 h-3" aria-hidden="true" />
                Password
              </span>
            )}
            {row.hasApiKey && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-medium">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                API Key
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'lastAccessedAt',
      label: 'Last Opened',
      render: (row) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {formatDateTime(row.lastAccessedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      className: 'text-right',
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            disabled={row.status !== 'ACTIVE' || launchingId === row._id}
            onClick={() => openPanelInIframe(row._id)}
            title={
              row.status === 'ACTIVE'
                ? 'Open admin panel inside iframe'
                : 'Panel is marked inactive'
            }
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {launchingId === row._id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Open Panel
          </button>
          <button
            type="button"
            title="Edit"
            aria-label={`Edit ${row.title}`}
            onClick={() => openEditModal(row)}
            className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-200 transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Delete"
            aria-label={`Delete ${row.title}`}
            onClick={() => setDeleteTarget(row)}
            className="p-2 rounded-lg text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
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
      {!activePanel ? (
        <>
          <PageHeader
            title="Game Admin Panels"
            description="Store admin URLs & encrypted credentials for every game and launch them inside the embedded workspace"
            action={
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 min-h-[42px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Game Admin
              </button>
            }
          />

          {actionError && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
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
                <div className="sm:col-span-2 lg:col-span-6">
                  <label
                    htmlFor="games-admin-search"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Search game admin panels
                  </label>
                  <div className="relative">
                    <Search
                      size={16}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="games-admin-search"
                      name="q"
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Game name, code, title, URL, or username"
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
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <label
                    htmlFor="games-admin-environment"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Environment
                  </label>
                  <select
                    id="games-admin-environment"
                    name="environment"
                    value={environmentFilter}
                    onChange={(e) => updateFilterParam('environment', e.target.value)}
                    className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2"
                  >
                    <option value="">All environments</option>
                    {ENVIRONMENT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <label
                    htmlFor="games-admin-status"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Status
                  </label>
                  <select
                    id="games-admin-status"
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
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <p className="text-xs text-slate-500 tabular-nums">
                  Showing <span className="font-semibold text-slate-700">{filteredEntries.length}</span> of{' '}
                  <span className="font-semibold text-slate-700">{entries.length}</span>{' '}
                  {entries.length === 1 ? 'admin panel' : 'admin panels'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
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
            data={filteredEntries}
            emptyMessage={
              hasActiveFilters
                ? 'No game admin panels match your search or filters.'
                : 'No game admin panels saved yet. Click "Add Game Admin" to configure one.'
            }
            onRowClick={(row) => {
              if (row.status === 'ACTIVE') {
                openPanelInIframe(row._id)
              } else {
                openEditModal(row)
              }
            }}
          />
        </>
      ) : (
        /* Embedded Iframe Admin Workspace */
        <div
          className={
            iframeExpanded
              ? 'fixed inset-3 z-50 bg-white border border-slate-300 rounded-2xl shadow-2xl flex flex-col overflow-hidden'
              : 'bg-white border border-slate-200 rounded-2xl shadow-sm flex flex-col overflow-hidden'
          }
        >
          {/* Workspace Header Toolbar */}
          <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={closeIframeWorkspace}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back to List
              </button>

              <div className="min-w-0">
                <label htmlFor="iframe-panel-switcher" className="sr-only">
                  Switch Game Admin Panel
                </label>
                <select
                  id="iframe-panel-switcher"
                  value={activeLaunch.gamesAdmin._id}
                  onChange={(e) => openPanelInIframe(e.target.value)}
                  className="min-h-[36px] bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-indigo-400 max-w-[260px]"
                >
                  {entries
                    .filter((item) => item.status === 'ACTIVE' || item._id === activeLaunch.gamesAdmin._id)
                    .map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.title} ({item.environment})
                      </option>
                    ))}
                </select>
              </div>

              {activeLaunch.loginUrl && activeLaunch.loginUrl !== activeLaunch.launchUrl && (
                <div className="inline-flex rounded-xl bg-slate-800 p-0.5 border border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setUrlMode('admin')
                      setIframeKey((k) => k + 1)
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      urlMode === 'admin'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Admin URL
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUrlMode('login')
                      setIframeKey((k) => k + 1)
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      urlMode === 'login'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Login URL
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                title="Reload iframe"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Reload
              </button>

              <button
                type="button"
                onClick={() => openEditModal(activeLaunch.gamesAdmin)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                Edit Credentials
              </button>

              <button
                type="button"
                onClick={() => setIframeExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                {iframeExpanded ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Exit Expand
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Expand
                  </>
                )}
              </button>

              {activeIframeUrl && (
                <a
                  href={activeIframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Open in New Tab
                </a>
              )}
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="px-4 py-2.5 bg-red-50 border-b border-red-200 text-red-700 text-xs flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Stored Credentials Vault Strip */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3">
            {activeLaunch.credentials?.username && (
              <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-slate-500 font-medium">Username:</span>
                <code className="font-mono text-slate-900 select-all">
                  {activeLaunch.credentials.username}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(activeLaunch.credentials.username, 'username')}
                  aria-label="Copy username"
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {copiedField === 'username' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {activeLaunch.credentials?.email && (
              <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-slate-500 font-medium">Email:</span>
                <code className="font-mono text-slate-900 select-all">
                  {activeLaunch.credentials.email}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(activeLaunch.credentials.email, 'email')}
                  aria-label="Copy email"
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {copiedField === 'email' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {activeLaunch.credentials?.password && (
              <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-slate-500 font-medium">Password:</span>
                <code className="font-mono text-slate-900 select-all">
                  {revealPassword ? activeLaunch.credentials.password : '••••••••••••'}
                </code>
                <button
                  type="button"
                  onClick={() => setRevealPassword((prev) => !prev)}
                  aria-label={revealPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={revealPassword}
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {revealPassword ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(activeLaunch.credentials.password, 'password')}
                  aria-label="Copy password"
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {copiedField === 'password' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {activeLaunch.credentials?.apiKey && (
              <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-slate-500 font-medium">API Key:</span>
                <code className="font-mono text-slate-900 select-all">
                  {revealApiKey ? activeLaunch.credentials.apiKey : '••••••••••••'}
                </code>
                <button
                  type="button"
                  onClick={() => setRevealApiKey((prev) => !prev)}
                  aria-label={revealApiKey ? 'Hide API key' : 'Show API key'}
                  aria-pressed={revealApiKey}
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {revealApiKey ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(activeLaunch.credentials.apiKey, 'apiKey')}
                  aria-label="Copy API key"
                  className="p-1 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                >
                  {copiedField === 'apiKey' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {activeLaunch.gamesAdmin.notes && (
              <p className="text-xs text-slate-600 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                {activeLaunch.gamesAdmin.notes}
              </p>
            )}

            <p className="ml-auto text-[11px] text-slate-500">
              If a game server blocks iframe embedding (<code>X-Frame-Options</code> / CSP), use{' '}
              <strong>Open in New Tab</strong>.
            </p>
          </div>

          {/* Embedded Iframe Surface */}
          {activeIframeUrl ? (
            <iframe
              key={`${activeLaunch.gamesAdmin._id}-${iframeKey}-${urlMode}`}
              src={activeIframeUrl}
              title={`${activeLaunch.gamesAdmin.title} Admin Panel`}
              allow="clipboard-read; clipboard-write; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              className={`w-full border-0 bg-white ${
                iframeExpanded ? 'flex-1 min-h-0' : 'h-[74vh] min-h-[600px]'
              }`}
            />
          ) : (
            <div className="p-12 text-center text-slate-500 text-sm">
              Invalid admin URL configured. Please edit this entry with a valid <code>https://</code>{' '}
              or <code>http://</code> URL.
            </div>
          )}
        </div>
      )}

      {/* Native <dialog> Modal for Adding / Editing a Game Admin Panel */}
      <dialog
        ref={dialogRef}
        aria-labelledby="game-admin-modal-title"
        onCancel={(e) => {
          e.preventDefault()
          if (!saving) closeModal()
        }}
        className="m-auto w-[min(680px,calc(100vw-2rem))] max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl text-slate-900"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
          <h2 id="game-admin-modal-title" className="text-lg font-semibold text-slate-900">
            {editingEntry ? `Edit ${editingEntry.title}` : 'Add Game Admin Panel'}
          </h2>
          <button
            type="button"
            onClick={closeModal}
            disabled={saving}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSaveEntry} className="p-6 space-y-5">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ga-game" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Linked Game (Optional)
              </label>
              <select
                id="ga-game"
                name="game"
                value={form.game}
                onChange={handleFormChange}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
              >
                <option value="">Standalone / Custom Game</option>
                {games.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ga-title"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Panel Title <span aria-hidden="true" className="text-red-500">*</span>
              </label>
              <input
                id="ga-title"
                name="title"
                type="text"
                value={form.title}
                onChange={handleFormChange}
                placeholder="e.g., Aviator Admin Panel"
                required
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="ga-environment"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Environment
              </label>
              <select
                id="ga-environment"
                name="environment"
                value={form.environment}
                onChange={handleFormChange}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
              >
                {ENVIRONMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ga-status"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Status
              </label>
              <select
                id="ga-status"
                name="status"
                value={form.status}
                onChange={handleFormChange}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="ga-admin-url"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Admin Panel URL <span aria-hidden="true" className="text-red-500">*</span>
              </label>
              <p id="ga-admin-url-hint" className="text-xs text-slate-500 mb-1.5">
                URL loaded inside the embedded iframe when opening this game&apos;s admin panel.
              </p>
              <input
                id="ga-admin-url"
                name="adminUrl"
                type="url"
                aria-describedby="ga-admin-url-hint"
                value={form.adminUrl}
                onChange={handleFormChange}
                placeholder="https://admin.game-domain.com"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="ga-login-url"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Login Page URL (Optional)
                </label>
                <input
                  id="ga-login-url"
                  name="loginUrl"
                  type="url"
                  value={form.loginUrl}
                  onChange={handleFormChange}
                  placeholder="https://admin.game-domain.com/login"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="ga-embed-mode"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Preferred Open Mode
                </label>
                <select
                  id="ga-embed-mode"
                  name="embedMode"
                  value={form.embedMode}
                  onChange={handleFormChange}
                  className="w-full min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
                >
                  {EMBED_MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <fieldset className="border border-slate-200 rounded-2xl p-4 space-y-4 bg-slate-50/50">
            <legend className="px-2 text-xs font-semibold text-slate-700 uppercase tracking-wide">
              Stored Admin Credentials (Encrypted at Rest)
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="ga-username"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Admin Username
                </label>
                <input
                  id="ga-username"
                  name="username"
                  type="text"
                  value={form.username}
                  onChange={handleFormChange}
                  placeholder="superadmin"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
                />
              </div>

              <div>
                <label
                  htmlFor="ga-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Admin Email
                </label>
                <input
                  id="ga-email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleFormChange}
                  placeholder="admin@game-domain.com"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
                />
              </div>

              <div>
                <label
                  htmlFor="ga-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Admin Password
                </label>
                {editingEntry?.hasPassword && (
                  <p id="ga-password-hint" className="text-[11px] text-slate-500 mb-1.5">
                    Leave blank to keep the existing encrypted password.
                  </p>
                )}
                <div className="relative">
                  <input
                    id="ga-password"
                    name="password"
                    type={showFormPassword ? 'text' : 'password'}
                    aria-describedby={editingEntry?.hasPassword ? 'ga-password-hint' : undefined}
                    value={form.password}
                    onChange={handleFormChange}
                    placeholder={
                      editingEntry?.hasPassword ? '•••••••• (unchanged)' : 'Enter admin password'
                    }
                    autoComplete="new-password"
                    className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl pl-3.5 pr-10 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((prev) => !prev)}
                    aria-label={showFormPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showFormPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showFormPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {editingEntry?.hasPassword && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="ga-clear-password"
                      name="clearPassword"
                      type="checkbox"
                      checked={form.clearPassword}
                      onChange={handleFormChange}
                      className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <label htmlFor="ga-clear-password" className="text-xs text-red-600">
                      Remove stored password
                    </label>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="ga-api-key"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  API Key / Secret Token (Optional)
                </label>
                {editingEntry?.hasApiKey && (
                  <p id="ga-apikey-hint" className="text-[11px] text-slate-500 mb-1.5">
                    Leave blank to keep the existing encrypted API key.
                  </p>
                )}
                <div className="relative">
                  <input
                    id="ga-api-key"
                    name="apiKey"
                    type={showFormApiKey ? 'text' : 'password'}
                    aria-describedby={editingEntry?.hasApiKey ? 'ga-apikey-hint' : undefined}
                    value={form.apiKey}
                    onChange={handleFormChange}
                    placeholder={editingEntry?.hasApiKey ? '•••••••• (unchanged)' : 'Optional admin token'}
                    autoComplete="off"
                    className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl pl-3.5 pr-10 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormApiKey((prev) => !prev)}
                    aria-label={showFormApiKey ? 'Hide API key' : 'Show API key'}
                    aria-pressed={showFormApiKey}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showFormApiKey ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {editingEntry?.hasApiKey && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="ga-clear-apikey"
                      name="clearApiKey"
                      type="checkbox"
                      checked={form.clearApiKey}
                      onChange={handleFormChange}
                      className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <label htmlFor="ga-clear-apikey" className="text-xs text-red-600">
                      Remove stored API key
                    </label>
                  </div>
                )}
              </div>
            </div>
          </fieldset>

          <div>
            <label htmlFor="ga-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              id="ga-notes"
              name="notes"
              rows={2}
              value={form.notes}
              onChange={handleFormChange}
              placeholder="e.g., VPN required, role restrictions, or login instructions"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 focus:bg-white"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeModal}
              disabled={saving}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : editingEntry ? (
                'Save Changes'
              ) : (
                'Create Game Admin'
              )}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Game Admin Panel"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}" and its stored credentials? This cannot be undone.`
            : ''
        }
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  )
}

export default GameAdmins
