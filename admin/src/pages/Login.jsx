import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import { loginAdmin, verifyMfaLogin } from '../api/axios'
import orengLogo from '../assets/orengelogo-.png'

function Login() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [mfaChallenge, setMfaChallenge] = useState(null)
  const [otpCode, setOtpCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)

  useEffect(() => {
    if (localStorage.getItem('token')) {
      navigate('/dashboard', { replace: true })
    }
  }, [navigate])

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
    setError('')
  }

  const completeLogin = (data) => {
    localStorage.setItem('token', data.token)
    localStorage.setItem('admin', JSON.stringify(data.admin))
    navigate('/dashboard')
  }

  const handleCredentialsSubmit = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const { data } = await loginAdmin(form.email, form.password)
      if (data.mfaRequired && data.mfaToken) {
        setMfaChallenge({
          mfaToken: data.mfaToken,
          email: data.admin?.email || form.email,
        })
        setOtpCode('')
        setRecoveryCode('')
        setUseRecoveryCode(false)
        return
      }

      completeLogin(data)
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleMfaSubmit = async (e) => {
    if (e.nativeEvent?.isComposing) return
    e.preventDefault()
    if (!mfaChallenge?.mfaToken) return

    setLoading(true)
    setError('')

    try {
      const payload = useRecoveryCode
        ? { mfaToken: mfaChallenge.mfaToken, recoveryCode: recoveryCode.trim() }
        : { mfaToken: mfaChallenge.mfaToken, code: otpCode.trim() }

      const { data } = await verifyMfaLogin(payload)
      completeLogin(data)
    } catch (err) {
      const message =
        err.response?.data?.message || 'Verification failed. Please check your code and try again.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  const handleResetToLogin = () => {
    setMfaChallenge(null)
    setOtpCode('')
    setRecoveryCode('')
    setUseRecoveryCode(false)
    setError('')
  }

  const toggleMfaMethod = () => {
    setUseRecoveryCode((prev) => !prev)
    setOtpCode('')
    setRecoveryCode('')
    setError('')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#172554] px-4 py-8 relative overflow-hidden">
      {/* Subtle ambient lighting depth */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(30,58,138,0.5),transparent_70%),radial-gradient(ellipse_60%_50%_at_80%_100%,rgba(249,115,22,0.1),transparent_60%)]" />

      <div className="relative w-full max-w-[420px]">
        {!mfaChallenge ? (
          <form
            onSubmit={handleCredentialsSubmit}
            className="bg-[#172554]/95 border border-blue-800/60 rounded-2xl p-7 sm:p-8 shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            {/* Brand Logo centered inside form */}
            <div className="flex flex-col items-center text-center mb-6">
              <img
                src={orengLogo}
                alt="Oreng"
                className="h-11 sm:h-12 w-auto object-contain mx-auto mb-2.5 drop-shadow-md"
              />
              <h1 className="text-base font-semibold text-white">Admin Sign In</h1>
              <p className="text-xs text-blue-200/75 mt-1">
                Sign in to your admin account to continue
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs font-medium flex items-center gap-2"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-200/60 pointer-events-none"
                  />
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={handleChange}
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder="admin@gamotech.com"
                    required
                    className="w-full min-h-[44px] bg-white/10 border border-white/15 rounded-xl py-2.5 pl-10 pr-4 text-base sm:text-sm text-white placeholder:text-blue-200/50 focus-visible:outline-2 focus-visible:outline-orange-400 focus-visible:outline-offset-2 focus:bg-white/15 focus:border-orange-500/80 transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-200/60 pointer-events-none"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={form.password}
                    onChange={handleChange}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    placeholder="Enter your password"
                    required
                    className="w-full min-h-[44px] bg-white/10 border border-white/15 rounded-xl py-2.5 pl-10 pr-11 text-base sm:text-sm text-white placeholder:text-blue-200/50 focus-visible:outline-2 focus-visible:outline-orange-400 focus-visible:outline-offset-2 focus:bg-white/15 focus:border-orange-500/80 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-blue-200/70 hover:text-white rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 focus-visible:outline-offset-1"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="w-4 h-4" />
                    ) : (
                      <Eye aria-hidden="true" className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] mt-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 active:from-orange-700 active:to-amber-700 disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20 text-sm cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-orange-300 focus-visible:outline-offset-2"
              >
                {loading ? (
                  <>
                    <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  'Sign In'
                )}
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handleMfaSubmit}
            className="bg-[#172554]/95 border border-blue-800/60 rounded-2xl p-7 sm:p-8 shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            <div className="flex flex-col items-center text-center mb-6">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-400/30 flex items-center justify-center mb-3">
                {useRecoveryCode ? (
                  <KeyRound aria-hidden="true" className="w-6 h-6 text-orange-400" />
                ) : (
                  <ShieldCheck aria-hidden="true" className="w-6 h-6 text-orange-400" />
                )}
              </div>
              <h1 className="text-base font-semibold text-white">Two-Factor Verification</h1>
              <p className="text-xs text-blue-200/80 mt-1 break-all">
                Verifying account <span className="font-medium text-white">{mfaChallenge.email}</span>
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs font-medium flex items-center gap-2"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-4">
              {!useRecoveryCode ? (
                <div>
                  <label
                    htmlFor="login-mfa-code"
                    className="block text-xs font-semibold text-slate-200 mb-1"
                  >
                    Authenticator Code
                  </label>
                  <p id="login-mfa-code-hint" className="text-xs text-blue-200/70 mb-2">
                    Enter the 6-digit code from your authenticator app.
                  </p>
                  <input
                    id="login-mfa-code"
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
                    aria-describedby="login-mfa-code-hint"
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      setError('')
                    }}
                    placeholder="000000"
                    required
                    className="w-full min-h-[48px] bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center font-mono text-xl tracking-[0.35em] text-white placeholder:text-blue-200/35 focus-visible:outline-2 focus-visible:outline-orange-400 focus-visible:outline-offset-2 focus:bg-white/15 focus:border-orange-500/80 transition-all"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="login-mfa-recovery"
                    className="block text-xs font-semibold text-slate-200 mb-1"
                  >
                    Recovery Code
                  </label>
                  <p id="login-mfa-recovery-hint" className="text-xs text-blue-200/70 mb-2">
                    Enter one of your single-use backup codes (for example A1B2C-3D4E5).
                  </p>
                  <input
                    id="login-mfa-recovery"
                    name="recoveryCode"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    enterKeyHint="done"
                    aria-describedby="login-mfa-recovery-hint"
                    value={recoveryCode}
                    onChange={(e) => {
                      setRecoveryCode(e.target.value.toUpperCase())
                      setError('')
                    }}
                    placeholder="XXXXX-XXXXX"
                    required
                    className="w-full min-h-[48px] bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center font-mono text-base tracking-[0.15em] text-white placeholder:text-blue-200/35 focus-visible:outline-2 focus-visible:outline-orange-400 focus-visible:outline-offset-2 focus:bg-white/15 focus:border-orange-500/80 transition-all"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20 text-sm cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-orange-300 focus-visible:outline-offset-2"
              >
                {loading ? (
                  <>
                    <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  'Verify & Sign In'
                )}
              </button>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleResetToLogin}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-2 text-blue-200/80 hover:text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
                >
                  <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
                  Use another account
                </button>
                <button
                  type="button"
                  onClick={toggleMfaMethod}
                  className="min-h-[34px] px-2 text-orange-300 hover:text-orange-200 font-medium rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400"
                >
                  {useRecoveryCode ? 'Use authenticator app' : 'Use a recovery code'}
                </button>
              </div>
            </div>
          </form>
        )}

        <p className="text-center text-blue-200/50 text-xs mt-5">
          Oreng Game Systems Studio &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  )
}

export default Login
