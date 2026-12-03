import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  X,
} from 'lucide-react'
import { getOperatorById, updateOperator } from '../api/axios'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'
import { SETTLEMENT_CYCLES, getSettlementCycleMeta } from '../utils/settlementCycles'

const COMMON_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'USDT']

const operatorToForm = (operator) => ({
  partner_code: operator.partner_code || '',
  operator_name: operator.operator_name || '',
  status: operator.status || 'active',
  ggr: operator.ggr ?? 0,
  settlement_cycle: operator.settlement_cycle || 'monthly',
  allowed_currencies: Array.isArray(operator.allowed_currencies)
    ? operator.allowed_currencies
    : [],
  allowed_callback_domains: Array.isArray(operator.allowed_callback_domains)
    ? operator.allowed_callback_domains
    : [],
  ip_whitelist: Array.isArray(operator.ip_whitelist)
    ? operator.ip_whitelist
    : [],
})

function EditOperator() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [form, setForm] = useState(null)
  const [credentials, setCredentials] = useState({
    api_key_hash: '',
    private_api_key: '',
  })
  const [showPrivateKey, setShowPrivateKey] = useState(false)
  const [regenerateApiKey, setRegenerateApiKey] = useState(false)
  const [regeneratePrivateKey, setRegeneratePrivateKey] = useState(false)
  const [generatedApiKey, setGeneratedApiKey] = useState('')
  const [currencyInput, setCurrencyInput] = useState('')
  const [domainInput, setDomainInput] = useState('')
  const [ipInput, setIpInput] = useState('')
  const [copiedField, setCopiedField] = useState('')
  const [fetching, setFetching] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const fetchOperator = async () => {
      try {
        const { data } = await getOperatorById(id)
        const op = data.operator
        setForm(operatorToForm(op))
        setCredentials({
          api_key_hash: op.api_key_hash || '',
          private_api_key: op.private_api_key || '',
        })
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load operator')
      } finally {
        setFetching(false)
      }
    }
    fetchOperator()
  }, [id])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({
      ...prev,
      [name]: name === 'partner_code' ? value.toUpperCase() : value,
    }))
    setError('')
  }

  const addListItems = (field, rawValue, { uppercase = false } = {}) => {
    const items = rawValue
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (uppercase ? item.toUpperCase() : item))

    if (!items.length) return
    setForm((prev) => ({
      ...prev,
      [field]: Array.from(new Set([...prev[field], ...items])),
    }))
  }

  const removeListItem = (field, itemToRemove) => {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].filter((item) => item !== itemToRemove),
    }))
  }

  const toggleCurrency = (currency) => {
    setForm((prev) => ({
      ...prev,
      allowed_currencies: prev.allowed_currencies.includes(currency)
        ? prev.allowed_currencies.filter((c) => c !== currency)
        : [...prev.allowed_currencies, currency],
    }))
  }

  const handleCopy = async (field, value) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(field)
      setTimeout(() => setCopiedField(''), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSuccess('')

    try {
      const pendingCurrencies = currencyInput
        .split(/[\n,]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
      const pendingDomains = domainInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const pendingIps = ipInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)

      const payload = {
        partner_code: form.partner_code.trim().toUpperCase(),
        operator_name: form.operator_name.trim(),
        status: form.status,
        ggr: form.ggr === '' ? 0 : Number(form.ggr),
        settlement_cycle: form.settlement_cycle || 'monthly',
        allowed_currencies: Array.from(
          new Set([...form.allowed_currencies, ...pendingCurrencies])
        ),
        allowed_callback_domains: Array.from(
          new Set([...form.allowed_callback_domains, ...pendingDomains])
        ),
        ip_whitelist: Array.from(new Set([...form.ip_whitelist, ...pendingIps])),
        regenerate_api_key: regenerateApiKey,
        regenerate_private_api_key: regeneratePrivateKey,
      }

      const { data } = await updateOperator(id, payload)
      const updated = data.operator
      setForm(operatorToForm(updated))
      setCredentials({
        api_key_hash: updated.api_key_hash || '',
        private_api_key: updated.private_api_key || '',
      })
      setCurrencyInput('')
      setDomainInput('')
      setIpInput('')
      setRegenerateApiKey(false)
      setRegeneratePrivateKey(false)

      if (data.generated_api_key) {
        setGeneratedApiKey(data.generated_api_key)
        setSuccess(
          'Operator updated and API key rotated! Copy the new API key below before leaving.'
        )
      } else {
        setSuccess('Operator updated successfully!')
        setTimeout(() => navigate('/operators'), 1200)
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update operator')
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  const readOnlyClass =
    'w-full bg-slate-100 border border-slate-200 rounded-xl py-2.5 px-4 text-xs font-mono text-slate-600'
  const labelClass = 'block text-sm font-medium text-slate-700 mb-1.5'

  if (fetching) return <LoadingSpinner />
  if (!form) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600">
        {error || 'Operator not found'}
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="Edit Operator"
        description="Update partner operator settings, security lists, and API credentials"
        action={
          <Link
            to="/operators"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-4 py-2.5 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Operators
          </Link>
        }
      />

      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          {success}
        </div>
      )}

      {generatedApiKey && (
        <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
            <KeyRound className="w-4 h-4" />
            New Plain API Key (shown once — copy now)
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={generatedApiKey}
              className="w-full bg-white border border-amber-300 rounded-xl py-2 px-3 font-mono text-xs text-amber-950 font-semibold"
            />
            <button
              type="button"
              onClick={() => handleCopy('generated_api_key', generatedApiKey)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 text-xs font-medium text-amber-900 shrink-0"
            >
              {copiedField === 'generated_api_key' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 mb-4">Basic Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Operator Name *</label>
              <input
                type="text"
                name="operator_name"
                value={form.operator_name}
                onChange={handleChange}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Partner Code *</label>
              <input
                type="text"
                name="partner_code"
                value={form.partner_code}
                onChange={handleChange}
                required
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                name="status"
                value={form.status}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>GGR (%)</label>
              <input
                type="number"
                name="ggr"
                value={form.ggr}
                onChange={handleChange}
                min="0"
                max="100"
                step="0.01"
                placeholder="0"
                className={inputClass}
              />
              <p className="text-xs text-slate-400 mt-1">
                Operator GGR share (0–100%)
              </p>
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Settlement Cycle</label>
              <select
                name="settlement_cycle"
                value={form.settlement_cycle}
                onChange={handleChange}
                className={inputClass}
              >
                {SETTLEMENT_CYCLES.map((cycle) => (
                  <option key={cycle.value} value={cycle.value}>
                    {cycle.label} — {cycle.description}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-400 mt-1">
                {getSettlementCycleMeta(form.settlement_cycle)?.description}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h3 className="text-base font-semibold text-slate-900">API Credentials</h3>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className={labelClass}>API Key Hash (SHA-256)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={credentials.api_key_hash || '—'}
                  className={readOnlyClass}
                />
                <button
                  type="button"
                  onClick={() => handleCopy('api_key_hash', credentials.api_key_hash)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0"
                >
                  {copiedField === 'api_key_hash' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className={labelClass}>Private API Key</label>
              <div className="flex items-center gap-2">
                <input
                  type={showPrivateKey ? 'text' : 'password'}
                  readOnly
                  value={credentials.private_api_key || ''}
                  placeholder="—"
                  className={readOnlyClass}
                />
                <button
                  type="button"
                  onClick={() => setShowPrivateKey((prev) => !prev)}
                  className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 shrink-0"
                  title={showPrivateKey ? 'Hide key' : 'Show key'}
                >
                  {showPrivateKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('private_api_key', credentials.private_api_key)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0"
                >
                  {copiedField === 'private_api_key' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={regenerateApiKey}
                onChange={(e) => setRegenerateApiKey(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              Rotate API Key on save
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={regeneratePrivateKey}
                onChange={(e) => setRegeneratePrivateKey(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
              Rotate Private API Key on save
            </label>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 mb-1">Allowed Currencies</h3>
          <p className="text-xs text-slate-500 mb-3">
            Select common currencies or add custom ISO currency codes.
          </p>
          <div className="flex flex-wrap gap-2 mb-3">
            {COMMON_CURRENCIES.map((currency) => {
              const selected = form.allowed_currencies.includes(currency)
              return (
                <button
                  key={currency}
                  type="button"
                  onClick={() => toggleCurrency(currency)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    selected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  {currency}
                </button>
              )
            })}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={currencyInput}
              onChange={(e) => setCurrencyInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addListItems('allowed_currencies', currencyInput, { uppercase: true })
                  setCurrencyInput('')
                }
              }}
              placeholder="Add custom currency (e.g. BDT, BRL, JPY)"
              className={`${inputClass} uppercase`}
            />
            <button
              type="button"
              onClick={() => {
                addListItems('allowed_currencies', currencyInput, { uppercase: true })
                setCurrencyInput('')
              }}
              className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
          {form.allowed_currencies.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {form.allowed_currencies.map((currency) => (
                <span
                  key={currency}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200"
                >
                  {currency}
                  <button
                    type="button"
                    onClick={() => removeListItem('allowed_currencies', currency)}
                    className="hover:text-indigo-900"
                    aria-label={`Remove ${currency}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900 mb-1">
              Allowed Callback Domains
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Domains permitted to receive webhook / wallet callbacks.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addListItems('allowed_callback_domains', domainInput)
                    setDomainInput('')
                  }
                }}
                placeholder="callbacks.royalgaming.com"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => {
                  addListItems('allowed_callback_domains', domainInput)
                  setDomainInput('')
                }}
                className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
            {form.allowed_callback_domains.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {form.allowed_callback_domains.map((domain) => (
                  <span
                    key={domain}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {domain}
                    <button
                      type="button"
                      onClick={() => removeListItem('allowed_callback_domains', domain)}
                      className="text-slate-400 hover:text-slate-700"
                      aria-label={`Remove ${domain}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900 mb-1">IP Whitelist</h3>
            <p className="text-xs text-slate-500 mb-3">
              Restrict API calls to specific IP addresses or CIDR ranges.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addListItems('ip_whitelist', ipInput)
                    setIpInput('')
                  }
                }}
                placeholder="203.0.113.10 or 203.0.113.0/24"
                className={`${inputClass} font-mono`}
              />
              <button
                type="button"
                onClick={() => {
                  addListItems('ip_whitelist', ipInput)
                  setIpInput('')
                }}
                className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
            {form.ip_whitelist.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {form.ip_whitelist.map((ip) => (
                  <span
                    key={ip}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    {ip}
                    <button
                      type="button"
                      onClick={() => removeListItem('ip_whitelist', ip)}
                      className="text-slate-400 hover:text-slate-700"
                      aria-label={`Remove ${ip}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <Link
            to="/operators"
            className="px-5 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-5 py-2.5 rounded-xl transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </>
  )
}

export default EditOperator
