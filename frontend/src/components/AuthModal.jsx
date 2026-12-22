import { useEffect, useRef, useState } from 'react'
import {
  EnvelopeSimple,
  Eye,
  EyeSlash,
  GoogleLogo,
  LockKey,
  SignIn,
  User,
  UserPlus,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { setStoredToken } from '../utils/authClient.js'
import './AuthModal.css'

export default function AuthModal({
  open,
  initialTab = 'login',
  googleClientId,
  t,
  onClose,
  onAuthenticated,
}) {
  const [tab, setTab] = useState(initialTab)
  const [identifier, setIdentifier] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [googleStatus, setGoogleStatus] = useState('idle') // idle | ready | unavailable

  const closeBtnRef = useRef(null)
  const googleBtnRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    setTab(initialTab)
    setError('')
    setShowPassword(false)
    setSubmitting(false)

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    requestAnimationFrame(() => closeBtnRef.current?.focus())

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, initialTab, onClose])

  useEffect(() => {
    if (!open) return undefined
    if (!googleClientId) {
      setGoogleStatus('unavailable')
      return undefined
    }

    let cancelled = false
    let attempts = 0
    let timerId = null

    async function handleGoogleCredential(response) {
      if (!response?.credential) return
      setSubmitting(true)
      setError('')
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: response.credential }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(data.message || t.auth.googleFailed)
        }
        setStoredToken(data.token)
        onAuthenticated(data.user)
        onClose()
      } catch (err) {
        if (!cancelled) {
          setError(err.message || t.auth.googleFailed)
        }
      } finally {
        if (!cancelled) {
          setSubmitting(false)
        }
      }
    }

    function tryRenderGoogle() {
      if (cancelled || !googleBtnRef.current) return false
      const gsi = window.google?.accounts?.id
      if (!gsi) return false
      try {
        gsi.initialize({
          client_id: googleClientId,
          callback: handleGoogleCredential,
        })
        googleBtnRef.current.innerHTML = ''
        gsi.renderButton(googleBtnRef.current, {
          theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          shape: 'pill',
          text: tab === 'register' ? 'signup_with' : 'signin_with',
          width: 320,
          logo_alignment: 'left',
        })
        setGoogleStatus('ready')
        return true
      } catch {
        setGoogleStatus('unavailable')
        return true
      }
    }

    if (!tryRenderGoogle()) {
      setGoogleStatus('idle')
      timerId = window.setInterval(() => {
        attempts += 1
        if (tryRenderGoogle()) {
          window.clearInterval(timerId)
        } else if (attempts >= 20) {
          window.clearInterval(timerId)
          if (!cancelled) {
            setGoogleStatus('unavailable')
          }
        }
      }, 250)
    }

    return () => {
      cancelled = true
      if (timerId) window.clearInterval(timerId)
    }
  }, [open, googleClientId, tab, onAuthenticated, onClose, t.auth.googleFailed])

  if (!open) return null

  function switchTab(nextTab) {
    setTab(nextTab)
    setError('')
  }

  async function handleLoginSubmit(event) {
    event.preventDefault()
    if (!identifier.trim() || !password) {
      setError(t.auth.fillAllFields)
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.message || t.auth.loginFailed)
      }
      setStoredToken(data.token)
      onAuthenticated(data.user)
      onClose()
    } catch (err) {
      setError(err.message || t.auth.loginFailed)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault()
    if (!username.trim() || !email.trim() || !password) {
      setError(t.auth.fillAllFields)
      return
    }
    if (password.length < 6) {
      setError(t.auth.passwordTooShort)
      return
    }
    if (password !== confirmPassword) {
      setError(t.auth.passwordMismatch)
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          displayName: displayName.trim(),
          password,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.message || t.auth.registerFailed)
      }
      setStoredToken(data.token)
      onAuthenticated(data.user)
      onClose()
    } catch (err) {
      setError(err.message || t.auth.registerFailed)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="auth-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        className="auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div className="auth-modal-header">
          <div>
            <h2 id="auth-modal-title">
              {tab === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
            </h2>
            <p className="auth-modal-subtitle">
              {tab === 'login' ? t.auth.loginSubtitle : t.auth.registerSubtitle}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="auth-close-btn"
            aria-label={t.auth.closeModal}
            onClick={onClose}
          >
            <X size={24} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={`auth-tab${tab === 'login' ? ' is-active' : ''}`}
            onClick={() => switchTab('login')}
          >
            <SignIn size={20} weight="duotone" aria-hidden="true" />
            <span>{t.auth.tabLogin}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            className={`auth-tab${tab === 'register' ? ' is-active' : ''}`}
            onClick={() => switchTab('register')}
          >
            <UserPlus size={20} weight="duotone" aria-hidden="true" />
            <span>{t.auth.tabRegister}</span>
          </button>
        </div>

        {error && (
          <div className="auth-error-alert" role="alert">
            <WarningCircle size={22} weight="fill" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form className="auth-form" onSubmit={handleLoginSubmit} noValidate>
            <label className="auth-field">
              <span>{t.auth.identifierLabel}</span>
              <div className="auth-input-wrap">
                <User size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                <input
                  type="text"
                  value={identifier}
                  autoComplete="username"
                  placeholder={t.auth.identifierPlaceholder}
                  disabled={submitting}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            </label>

            <label className="auth-field">
              <span>{t.auth.passwordLabel}</span>
              <div className="auth-input-wrap">
                <LockKey size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  autoComplete="current-password"
                  placeholder={t.auth.passwordPlaceholder}
                  disabled={submitting}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeSlash size={20} weight="duotone" aria-hidden="true" />
                  ) : (
                    <Eye size={20} weight="duotone" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <button type="submit" className="auth-submit-btn" disabled={submitting}>
              <SignIn size={22} weight="bold" aria-hidden="true" />
              <span>{submitting ? t.auth.submitting : t.auth.submitLogin}</span>
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={handleRegisterSubmit} noValidate>
            <div className="auth-row-2">
              <label className="auth-field">
                <span>{t.auth.usernameLabel}</span>
                <div className="auth-input-wrap">
                  <User size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                  <input
                    type="text"
                    value={username}
                    autoComplete="username"
                    placeholder={t.auth.usernamePlaceholder}
                    disabled={submitting}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
              </label>

              <label className="auth-field">
                <span>{t.auth.displayNameLabel}</span>
                <div className="auth-input-wrap">
                  <input
                    type="text"
                    className="no-left-icon"
                    value={displayName}
                    autoComplete="name"
                    placeholder={t.auth.displayNamePlaceholder}
                    disabled={submitting}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              </label>
            </div>

            <label className="auth-field">
              <span>{t.auth.emailLabel}</span>
              <div className="auth-input-wrap">
                <EnvelopeSimple size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                <input
                  type="email"
                  value={email}
                  autoComplete="email"
                  placeholder={t.auth.emailPlaceholder}
                  disabled={submitting}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </label>

            <div className="auth-row-2">
              <label className="auth-field">
                <span>{t.auth.passwordLabel}</span>
                <div className="auth-input-wrap">
                  <LockKey size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    autoComplete="new-password"
                    placeholder={t.auth.passwordPlaceholder}
                    disabled={submitting}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </label>

              <label className="auth-field">
                <span>{t.auth.confirmPasswordLabel}</span>
                <div className="auth-input-wrap">
                  <LockKey size={20} weight="duotone" className="auth-field-icon" aria-hidden="true" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    autoComplete="new-password"
                    placeholder={t.auth.confirmPasswordPlaceholder}
                    disabled={submitting}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </label>
            </div>

            <button type="submit" className="auth-submit-btn" disabled={submitting}>
              <UserPlus size={22} weight="bold" aria-hidden="true" />
              <span>{submitting ? t.auth.submitting : t.auth.submitRegister}</span>
            </button>
          </form>
        )}

        <div className="auth-divider">
          <span>{t.auth.orContinueWith}</span>
        </div>

        <div className="auth-google-area">
          <div ref={googleBtnRef} className="auth-google-slot" />
          {googleStatus === 'unavailable' && (
            <div className="auth-google-note">
              <GoogleLogo size={20} weight="bold" aria-hidden="true" />
              <span>{t.auth.googleUnavailable}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
