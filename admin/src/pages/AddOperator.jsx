import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Copy, KeyRound, Loader2, Plus, Save, X } from 'lucide-react'
import { createOperator, getOperators } from '../api/axios'
import PageHeader from '../components/PageHeader'
import { suggestOperatorId } from '../utils/operatorId'
import { SETTLEMENT_CYCLES, getSettlementCycleMeta } from '../utils/settlementCycles'

const COMMON_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'USDT']

const initialForm = {
  partner_code: '',
  operator_name: '',
  status: 'active',
  ggr: '0',
  settlement_cycle: 'monthly',
  api_key: '',
  private_api_key: '',
  allowed_currencies: ['INR'],
  allowed_callback_domains: [],
  ip_whitelist: [],
}

function AddOperator() {
  const navigate = useNavigate()
  const [form, setForm] = useState(initialForm)
  const [partnerCodeEdited, setPartnerCodeEdited] = useState(false)
  const [existingPartnerCodes, setExistingPartnerCodes] = useState([])
  const [currencyInput, setCurrencyInput] = useState('')
  const [domainInput, setDomainInput] = useState('')
  const [ipInput, setIpInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [createdResult, setCreatedResult] = useState(null)
  const [copiedField, setCopiedField] = useState('')

  useEffect(() => {
    const fetchPartnerCodes = async () => {
      try {
        const { data } = await getOperators()
        setExistingPartnerCodes(
          (data.operators || [])
            .map((op) => op.partner_code)
            .filter(Boolean)
        )
      } catch {
        setExistingPartnerCodes([])
      }
    }
    fetchPartnerCodes()
  }, [])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => {
      const next = { ...prev, [name]: value }
      if (name === 'operator_name' && !partnerCodeEdited) {
        next.partner_code = value
          ? suggestOperatorId(value, existingPartnerCodes)
          : ''
      }
      if (name === 'partner_code') {
        next.partner_code = value.toUpperCase()
      }
      return next
    })
    if (name === 'partner_code') {
      setPartnerCodeEdited(Boolean(value.trim()))
    }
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
        partner_code:
          form.partner_code.trim().toUpperCase() ||
          suggestOperatorId(form.operator_name, existingPartnerCodes),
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
      }

      if (form.api_key.trim()) payload.api_key = form.api_key.trim()
      if (form.private_api_key.trim()) {
        payload.private_api_key = form.private_api_key.trim()
      }

      const { data } = await createOperator(payload)
      setCreatedResult({
        operator: data.operator,
        generated_api_key: data.generated_api_key,
      })
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create operator')
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  const labelClass = 'block text-sm font-medium text-slate-700 mb-1.5'

  if (createdResult) {
    const { operator, generated_api_key } = createdResult
    const credentialRows = [
      {
        key: 'partner_code',
        label: 'Partner Code',
        value: operator.partner_code,
      },
      ...(generated_api_key
        ? [
            {
              key: 'api_key',
              label: 'API Key (copy now — only its SHA-256 hash is stored)',
              value: generated_api_key,
              highlight: true,
            },
          ]
        : []),
      {
        key: 'api_key_hash',
        label: 'API Key Hash (SHA-256)',
        value: operator.api_key_hash,
      },
      {
        key: 'private_api_key',
        label: 'Private API Key',
        value: operator.private_api_key,
      },
    ]

    return (
      <>
        <PageHeader
          title="Operator Created"
          description="Save the generated API credentials before leaving this page"
        />
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
            <KeyRound className="w-5 h-5 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-sm">
                {operator.operator_name} ({operator.partner_code}) has been created.
              </p>
              <p className="text-xs mt-1 text-emerald-700">
                Copy the plain API key below now. For security, only its SHA-256 hash is persisted in the database.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {credentialRows.map((row) => (
              <div key={row.key}>
                <label className={labelClass}>{row.label}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={row.value || '—'}
                    className={`w-full font-mono text-xs rounded-xl py-2.5 px-4 border ${
                      row.highlight
                        ? 'bg-amber-50 border-amber-300 text-amber-950 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(row.key, row.value)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0"
                  >
                    {copiedField === row.key ? (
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
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setCreatedResult(null)
                setForm(initialForm)
                setPartnerCodeEdited(false)
                setCurrencyInput('')
                setDomainInput('')
                setIpInput('')
              }}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl"
            >
              Add Another
            </button>
            <button
              type="button"
              onClick={() => navigate('/operators')}
              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-5 py-2.5 rounded-xl transition-colors"
            >
              Done — Go to Operators
            </button>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Add Operator"
        description="Create a new partner operator and configure credentials and security restrictions"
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
                placeholder="Royal Gaming"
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
                placeholder="ROYAL-GAMING-001"
                className={`${inputClass} font-mono uppercase`}
              />
              <p className="text-xs text-slate-400 mt-1">
                Unique uppercase identifier (auto-suggested from name)
              </p>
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
                Operator GGR share percentage (0–100%)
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

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 mb-1">API Credentials</h3>
          <p className="text-xs text-slate-500 mb-4">
            Leave blank to auto-generate secure keys on save. The plain API key will be hashed (SHA-256) into <code className="bg-slate-100 px-1 rounded">api_key_hash</code>.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Custom API Key (optional)</label>
              <input
                type="text"
                name="api_key"
                value={form.api_key}
                onChange={handleChange}
                placeholder="Auto-generated if left blank"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Custom Private API Key (optional)</label>
              <input
                type="text"
                name="private_api_key"
                value={form.private_api_key}
                onChange={handleChange}
                placeholder="Auto-generated if left blank"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          <div>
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
                Creating...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Create Operator
              </>
            )}
          </button>
        </div>
      </form>
    </>
  )
}

export default AddOperator
