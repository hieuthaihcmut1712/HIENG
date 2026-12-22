import { useCallback, useEffect, useState } from 'react'
import Header from './components/Header.jsx'
import AuthModal from './components/AuthModal.jsx'
import VocabularySection from './components/VocabularySection.jsx'
import { TRANSLATIONS } from './i18n.js'
import { authFetch, clearStoredToken, getStoredToken } from './utils/authClient.js'

function readStored(key, fallback, allowed) {
  try {
    const val = window.localStorage.getItem(key)
    return allowed.includes(val) ? val : fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('vocabulary')
  const [theme, setTheme] = useState(() => readStored('hieng-theme', 'light', ['light', 'dark']))
  const [lang, setLang] = useState(() => readStored('hieng-lang', 'vi', ['vi', 'en']))
  const [user, setUser] = useState(null)
  const [googleClientId, setGoogleClientId] = useState('')
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalTab, setAuthModalTab] = useState('login')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem('hieng-theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = lang
    try {
      window.localStorage.setItem('hieng-lang', lang)
    } catch {
      // ignore storage errors
    }
  }, [lang])

  useEffect(() => {
    let active = true

    async function bootstrapAuth() {
      try {
        const cfgRes = await fetch('/api/auth/config')
        if (cfgRes.ok) {
          const cfg = await cfgRes.json()
          if (active) {
            setGoogleClientId(cfg.googleClientId || '')
          }
        }
      } catch {
        // ignore config fetch error
      }

      if (!getStoredToken()) return
      try {
        const meRes = await authFetch('/api/auth/me')
        if (meRes.ok) {
          const me = await meRes.json()
          if (active) setUser(me)
        }
      } catch {
        // ignore network error
      }
    }

    function handleUnauthorized() {
      setUser(null)
    }

    bootstrapAuth()
    window.addEventListener('hieng:unauthorized', handleUnauthorized)
    return () => {
      active = false
      window.removeEventListener('hieng:unauthorized', handleUnauthorized)
    }
  }, [])

  const handleOpenAuth = useCallback((initialTab = 'login') => {
    setAuthModalTab(initialTab)
    setAuthModalOpen(true)
  }, [])

  const handleCloseAuth = useCallback(() => {
    setAuthModalOpen(false)
  }, [])

  const handleAuthenticated = useCallback((nextUser) => {
    setUser(nextUser)
  }, [])

  const handleLogout = useCallback(async () => {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore logout error
    } finally {
      clearStoredToken()
      setUser(null)
    }
  }, [])

  const t = TRANSLATIONS[lang]
  const current = activeTab === 'home' ? t.home : t.lesson

  return (
    <>
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'vi' ? 'en' : 'vi'))}
        user={user}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        t={t}
      />
      <main className="page-main">
        {activeTab === 'vocabulary' ? (
          <VocabularySection lang={lang} t={t} user={user} onOpenAuth={handleOpenAuth} />
        ) : (
          <section className="section-placeholder" aria-live="polite">
            <h1>{current.title}</h1>
            <p>{current.description}</p>
          </section>
        )}
      </main>
      <AuthModal
        open={authModalOpen}
        initialTab={authModalTab}
        googleClientId={googleClientId}
        t={t}
        onClose={handleCloseAuth}
        onAuthenticated={handleAuthenticated}
      />
    </>
  )
}
