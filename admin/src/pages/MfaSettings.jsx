import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from 'lucide-react'
import {
  cancelMfaSetup,
  disableMfa,
  getMfaStatus,
  regenerateMfaRecoveryCodes,
  setupMfa,
  verifyMfaSetup,
} from '../api/axios'
import LoadingSpinner from '../components/LoadingSpinner'
import PageHeader from '../components/PageHeader'

function syncStoredAdminMfaFlag(mfaEnabled) {
  try {
    const raw = localStorage.getItem('admin')
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      localStorage.setItem('admin', JSON.stringify({ ...parsed, mfaEnabled: Boolean(mfaEnabled) }))
    }
  } catch {
    // Ignore storage parse issues
  }
}

function MfaSettings() {
  const [loading, setLoading] = useState(true)
  const [mfaEnabled, setMfaEnabled] = useState(false)
  const [hasPendingSetup, setHasPendingSetup] = useState(false)
  const [recoveryCodesRemaining, setRecoveryCodesRemaining] = useState(0)

  const [setupData, setSetupData] = useState(null)
  const [setupCode, setSetupCode] = useState('')
  const [setupLoading, setSetupLoading] = useState(false)
  const [verifyLoading, setVerifyLoading] = useState(false)

  const [newRecoveryCodes, setNewRecoveryCodes] = useState([])
  const [copiedSecret, setCopiedSecret] = useState(false)
  const [copiedCodes, setCopiedCodes] = useState(false)

  const [regenCode, setRegenCode] = useState('')
  const [regenLoading, setRegenLoading] = useState(false)

  const [disablePassword, setDisablePassword] = useState('')
  const [disableFactor, setDisableFactor] = useState('')
  const [disableUseRecovery, setDisableUseRecovery] = useState(false)
  const [disableLoading, setDisableLoading] = useState(false)

  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    const loadMfaStatus = async () => {
      try {
        const { data } = await getMfaStatus()
        const enabled = Boolean(data.mfaEnabled)
        setMfaEnabled(enabled)
        setHasPendingSetup(Boolean(data.hasPendingSetup))
        setRecoveryCodesRemaining(data.recoveryCodesRemaining || 0)
        syncStoredAdminMfaFlag(enabled)
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load MFA settings')
      } finally {
        setLoading(false)
      }
    }

    loadMfaStatus()
  }, [])

  const handleStartSetup = async () => {
    setSetupLoading(true)
    setError('')
    setSuccessMessage('')
    setNewRecoveryCodes([])
    try {
      const { data } = await setupMfa()
      setSetupData({
        qrCode: data.qrCode,
        manualEntryKey: data.manualEntryKey,
      })
      setHasPendingSetup(true)
      setSetupCode('')
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to initiate MFA setup')
    } finally {
      setSetupLoading(false)
    }
  }

  const handleCancelSetup = async () => {
    setSetupLoading(true)
    setError('')
    try {
      await cancelMfaSetup()
      setSetupData(null)
      setSetupCode('')
      setHasPendingSetup(false)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to cancel MFA setup')
    } finally {
      setSetupLoading(false)
    }
  }

  const handleVerifySetup = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    setVerifyLoading(true)
    setError('')
    setSuccessMessage('')

    try {
      const { data } = await verifyMfaSetup(setupCode.trim())
      setMfaEnabled(true)
      setHasPendingSetup(false)
      setSetupData(null)
      setSetupCode('')
      setNewRecoveryCodes(data.recoveryCodes || [])
      setRecoveryCodesRemaining(
        data.recoveryCodesRemaining ?? (data.recoveryCodes ? data.recoveryCodes.length : 0)
      )
      syncStoredAdminMfaFlag(true)
      setSuccessMessage('Two-factor authentication is now enabled on your account.')
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid verification code')
    } finally {
      setVerifyLoading(false)
    }
  }

  const handleRegenerateCodes = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    setRegenLoading(true)
    setError('')
    setSuccessMessage('')

    try {
      const { data } = await regenerateMfaRecoveryCodes(regenCode.trim())
      setNewRecoveryCodes(data.recoveryCodes || [])
      setRecoveryCodesRemaining(
        data.recoveryCodesRemaining ?? (data.recoveryCodes ? data.recoveryCodes.length : 0)
      )
      setRegenCode('')
      setSuccessMessage('Generated a new set of recovery codes. Previous recovery codes are now invalid.')
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to regenerate recovery codes')
    } finally {
      setRegenLoading(false)
    }
  }

  const handleDisableMfa = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    setDisableLoading(true)
    setError('')
    setSuccessMessage('')

    try {
      const payload = {
        password: disablePassword,
        ...(disableUseRecovery
          ? { recoveryCode: disableFactor.trim() }
          : { code: disableFactor.trim() }),
      }
      await disableMfa(payload)
      setMfaEnabled(false)
      setHasPendingSetup(false)
      setRecoveryCodesRemaining(0)
      setNewRecoveryCodes([])
      setDisablePassword('')
      setDisableFactor('')
      setDisableUseRecovery(false)
      syncStoredAdminMfaFlag(false)
      setSuccessMessage('Two-factor authentication has been disabled.')
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to disable MFA')
    } finally {
      setDisableLoading(false)
    }
  }

  const handleCopyText = async (text, target) => {
    try {
      await navigator.clipboard.writeText(text)
      if (target === 'secret') {
        setCopiedSecret(true)
        setTimeout(() => setCopiedSecret(false), 2000)
      } else {
        setCopiedCodes(true)
        setTimeout(() => setCopiedCodes(false), 2000)
      }
    } catch {
      setError('Clipboard access was denied. Please copy manually.')
    }
  }

  const handleDownloadCodes = () => {
    const content = [
      'Oreng Gaming Studio - Admin MFA Recovery Codes',
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each recovery code can be used once if you lose access to your authenticator app:',
      ...newRecoveryCodes.map((code, index) => `${index + 1}. ${code}`),
    ].join('\n')

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'oreng-admin-mfa-recovery-codes.txt'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  if (loading) return <LoadingSpinner />

  return (
    <>
      <PageHeader
        title="MFA & Security"
        description="Protect your admin sign-in with an authenticator app (TOTP) and single-use recovery codes"
      />

      {error && (
        <div
          role="alert"
          className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5"
        >
          <AlertTriangle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="mb-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2.5"
        >
          <ShieldCheck aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Current MFA status summary card */}
      <section
        aria-labelledby="mfa-status-heading"
        className="mb-6 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                mfaEnabled
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  : 'bg-amber-50 text-amber-600 border border-amber-200'
              }`}
            >
              {mfaEnabled ? (
                <ShieldCheck aria-hidden="true" className="w-5 h-5" />
              ) : (
                <ShieldAlert aria-hidden="true" className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 id="mfa-status-heading" className="text-base font-semibold text-slate-900">
                  Two-Factor Authentication (TOTP)
                </h2>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    mfaEnabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {mfaEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-1">
                {mfaEnabled
                  ? `Protected with an authenticator app. ${recoveryCodesRemaining} backup recovery ${
                      recoveryCodesRemaining === 1 ? 'code' : 'codes'
                    } remaining.`
                  : 'Require a 6-digit code from Google Authenticator, Authy, or 1Password when signing in.'}
              </p>
            </div>
          </div>

          {!mfaEnabled && !setupData && (
            <button
              type="button"
              onClick={handleStartSetup}
              disabled={setupLoading}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
            >
              {setupLoading ? (
                <>
                  <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                  <span>Preparing setup...</span>
                </>
              ) : (
                <>
                  <Smartphone aria-hidden="true" className="w-4 h-4" />
                  <span>Set Up MFA</span>
                </>
              )}
            </button>
          )}
        </div>

        {!mfaEnabled && !setupData && hasPendingSetup && (
          <p className="mt-4 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
            An unverified MFA setup is pending on this account. Click <strong>Set Up MFA</strong> to generate a new QR code and complete verification.
          </p>
        )}
      </section>

      {/* One-time recovery codes callout when generated/rotated */}
      {newRecoveryCodes.length > 0 && (
        <section
          aria-labelledby="recovery-codes-banner-title"
          className="mb-6 bg-amber-50/80 border border-amber-300 rounded-2xl p-6 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
            <div>
              <h2
                id="recovery-codes-banner-title"
                className="text-base font-semibold text-amber-950 flex items-center gap-2"
              >
                <KeyRound aria-hidden="true" className="w-4 h-4 text-amber-700" />
                Save Your Backup Recovery Codes
              </h2>
              <p className="text-sm text-amber-900/80 mt-1">
                Each code can be used once to sign in if you lose access to your authenticator device. These codes will not be shown again.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopyText(newRecoveryCodes.join('\n'), 'codes')}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-700"
              >
                {copiedCodes ? (
                  <>
                    <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    Copy All
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadCodes}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-700"
              >
                <Download aria-hidden="true" className="w-3.5 h-3.5" />
                Download .txt
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
            {newRecoveryCodes.map((code) => (
              <div
                key={code}
                className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-center font-mono text-sm font-semibold text-slate-900 tracking-wider select-all"
              >
                {code}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNewRecoveryCodes([])}
            className="text-xs font-medium text-amber-900 hover:text-amber-950 underline underline-offset-2 cursor-pointer"
          >
            I have saved these recovery codes safely
          </button>
        </section>
      )}

      {/* Active Setup Wizard when user clicked Set Up MFA */}
      {!mfaEnabled && setupData && (
        <section
          aria-labelledby="mfa-setup-wizard-heading"
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs"
        >
          <h2 id="mfa-setup-wizard-heading" className="text-base font-semibold text-slate-900 mb-1">
            Configure Your Authenticator App
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            Scan the QR code below or enter the setup key manually, then confirm with a 6-digit code.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="flex flex-col items-center p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs mb-4">
                <img
                  src={setupData.qrCode}
                  alt="Scan this QR code with your authenticator app"
                  width={200}
                  height={200}
                  className="w-48 h-48 object-contain"
                />
              </div>

              <div className="w-full">
                <p className="text-xs font-medium text-slate-600 mb-1.5 text-center">
                  Or enter this setup key manually
                </p>
                <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3 py-2">
                  <code className="flex-1 text-xs font-mono text-slate-900 break-all select-all">
                    {setupData.manualEntryKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(setupData.manualEntryKey, 'secret')}
                    aria-label="Copy setup key"
                    className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    {copiedSecret ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <form onSubmit={handleVerifySetup} className="space-y-4">
              <div>
                <label
                  htmlFor="mfa-setup-code"
                  className="block text-sm font-medium text-slate-800 mb-1"
                >
                  Verification Code
                </label>
                <p id="mfa-setup-code-hint" className="text-xs text-slate-500 mb-2">
                  Enter the current 6-digit code shown in your authenticator app.
                </p>
                <input
                  id="mfa-setup-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-describedby="mfa-setup-code-hint"
                  value={setupCode}
                  onChange={(e) => {
                    setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    setError('')
                  }}
                  placeholder="000000"
                  required
                  className="w-full min-h-[48px] bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 font-mono text-lg tracking-[0.35em] text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={verifyLoading || setupCode.length !== 6}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-5 py-2 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
                >
                  {verifyLoading ? (
                    <>
                      <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck aria-hidden="true" className="w-4 h-4" />
                      <span>Verify & Enable MFA</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCancelSetup}
                  disabled={setupLoading || verifyLoading}
                  className="inline-flex items-center justify-center min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-600 focus-visible:outline-offset-2"
                >
                  Cancel Setup
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* Management cards when MFA is enabled */}
      {mfaEnabled && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Regenerate recovery codes */}
          <section
            aria-labelledby="regen-codes-heading"
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs"
          >
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0">
                <RefreshCw aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <h2 id="regen-codes-heading" className="text-base font-semibold text-slate-900">
                  Regenerate Recovery Codes
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Remaining codes:{' '}
                  <strong className="text-slate-700">{recoveryCodesRemaining}</strong>. Generating a new set invalidates any previously issued recovery codes.
                </p>
              </div>
            </div>

            <form onSubmit={handleRegenerateCodes} className="space-y-4">
              <div>
                <label
                  htmlFor="regen-mfa-code"
                  className="block text-sm font-medium text-slate-800 mb-1"
                >
                  Authenticator Code
                </label>
                <p id="regen-mfa-code-hint" className="text-xs text-slate-500 mb-2">
                  Confirm with a 6-digit code from your authenticator app to issue 8 fresh recovery codes.
                </p>
                <input
                  id="regen-mfa-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-describedby="regen-mfa-code-hint"
                  value={regenCode}
                  onChange={(e) => {
                    setRegenCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    setError('')
                  }}
                  placeholder="000000"
                  required
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-4 py-2 font-mono text-base tracking-[0.35em] text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2 focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={regenLoading || regenCode.length !== 6}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-indigo-600 focus-visible:outline-offset-2"
              >
                {regenLoading ? (
                  <>
                    <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                    <span>Regenerating...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw aria-hidden="true" className="w-4 h-4" />
                    <span>Generate New Codes</span>
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Disable MFA */}
          <section
            aria-labelledby="disable-mfa-heading"
            className="bg-white border border-red-200/80 rounded-2xl p-6 shadow-xs"
          >
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0">
                <ShieldOff aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <h2 id="disable-mfa-heading" className="text-base font-semibold text-slate-900">
                  Disable Two-Factor Authentication
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Removing MFA lowers account security. Confirm with your password and a valid authenticator or recovery code.
                </p>
              </div>
            </div>

            <form onSubmit={handleDisableMfa} className="space-y-4">
              <div>
                <label
                  htmlFor="disable-mfa-password"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Current Password
                </label>
                <input
                  id="disable-mfa-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  enterKeyHint="next"
                  value={disablePassword}
                  onChange={(e) => {
                    setDisablePassword(e.target.value)
                    setError('')
                  }}
                  placeholder="Enter your admin password"
                  required
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-4 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-red-600 focus-visible:outline-offset-2 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="disable-mfa-factor"
                    className="block text-sm font-medium text-slate-800"
                  >
                    {disableUseRecovery ? 'Recovery Code' : 'Authenticator Code'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setDisableUseRecovery((prev) => !prev)
                      setDisableFactor('')
                      setError('')
                    }}
                    className="text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600 rounded"
                  >
                    {disableUseRecovery ? 'Use authenticator code' : 'Use recovery code'}
                  </button>
                </div>
                <p id="disable-mfa-factor-hint" className="text-xs text-slate-500 mb-2">
                  {disableUseRecovery
                    ? 'Enter one of your unused backup recovery codes.'
                    : 'Enter a 6-digit code from your authenticator app.'}
                </p>
                <input
                  id="disable-mfa-factor"
                  name={disableUseRecovery ? 'recoveryCode' : 'code'}
                  type="text"
                  inputMode={disableUseRecovery ? 'text' : 'numeric'}
                  autoComplete={disableUseRecovery ? 'off' : 'one-time-code'}
                  pattern={disableUseRecovery ? undefined : '\\d{6}'}
                  maxLength={disableUseRecovery ? 24 : 6}
                  autoCorrect="off"
                  autoCapitalize={disableUseRecovery ? 'characters' : 'none'}
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-describedby="disable-mfa-factor-hint"
                  value={disableFactor}
                  onChange={(e) => {
                    const raw = e.target.value
                    setDisableFactor(
                      disableUseRecovery
                        ? raw.toUpperCase()
                        : raw.replace(/\D/g, '').slice(0, 6)
                    )
                    setError('')
                  }}
                  placeholder={disableUseRecovery ? 'XXXXX-XXXXX' : '000000'}
                  required
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-300 rounded-xl px-4 py-2 font-mono text-base tracking-[0.2em] text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-red-600 focus-visible:outline-offset-2 focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={disableLoading || !disablePassword || !disableFactor}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-red-600 focus-visible:outline-offset-2"
              >
                {disableLoading ? (
                  <>
                    <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                    <span>Disabling MFA...</span>
                  </>
                ) : (
                  <>
                    <ShieldOff aria-hidden="true" className="w-4 h-4" />
                    <span>Disable MFA</span>
                  </>
                )}
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

export default MfaSettings
