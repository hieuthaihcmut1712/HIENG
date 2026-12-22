import { useEffect, useState } from 'react'
import {
  BookOpenText,
  Globe,
  GraduationCap,
  List,
  Moon,
  SignIn,
  SignOut,
  Sun,
  X,
} from '@phosphor-icons/react'
import './Header.css'

function LogoMark() {
  return (
    <svg
      className="brand-emblem"
      width="48"
      height="48"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="14" fill="url(#hieng-clay-bg)" />
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="12"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="2"
      />
      <path
        d="M12.5 11.5v17M27.5 11.5v17M12.5 20h15"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="10" r="4.5" fill="#EA580C" stroke="#FFFFFF" strokeWidth="2" />
      <defs>
        <linearGradient
          id="hieng-clay-bg"
          x1="4"
          y1="2"
          x2="36"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#818CF8" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function UserAvatar({ user }) {
  const [imgFailed, setImgFailed] = useState(false)
  const label = (user?.displayName || user?.username || 'U').trim()
  const initial = label.charAt(0).toUpperCase()

  useEffect(() => {
    setImgFailed(false)
  }, [user?.avatarUrl])

  if (user?.avatarUrl && !imgFailed) {
    return (
      <img
        src={user.avatarUrl}
        alt={label}
        className="user-avatar-img"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
      />
    )
  }
  return (
    <span className="user-avatar-fallback" aria-hidden="true">
      {initial}
    </span>
  )
}

export default function Header({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  lang,
  onToggleLang,
  user,
  onOpenAuth,
  onLogout,
  t,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navItems = [
    { id: 'vocabulary', label: t.nav.vocabulary, href: '#vocabulary', Icon: BookOpenText },
    { id: 'lesson', label: t.nav.lesson, href: '#lesson', Icon: GraduationCap },
  ]

  useEffect(() => {
    if (!menuOpen) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [menuOpen])

  function handleSelect(event, id) {
    event.preventDefault()
    onSelectTab(id)
    setMenuOpen(false)
  }

  function renderNavItems() {
    return navItems.map(({ id, label, href, Icon }) => {
      const isActive = activeTab === id
      return (
        <a
          key={id}
          href={href}
          className={`nav-item${isActive ? ' is-active' : ''}`}
          aria-current={isActive ? 'page' : undefined}
          onClick={(event) => handleSelect(event, id)}
        >
          <Icon size={26} weight="duotone" aria-hidden="true" />
          <span>{label}</span>
        </a>
      )
    })
  }

  const displayName = user?.displayName || user?.username || ''

  return (
    <header className="site-header">
      <div className="header-inner">
        <a
          href="#home"
          className="brand-link"
          aria-current={activeTab === 'home' ? 'page' : undefined}
          onClick={(event) => handleSelect(event, 'home')}
        >
          <LogoMark />
          <span className="brand-name">HIENG</span>
        </a>

        <nav className="desktop-nav" aria-label={t.nav.primaryNav}>
          {renderNavItems()}
        </nav>

        <div className="header-controls">
          <button
            type="button"
            className="control-btn lang-toggle"
            aria-label={t.nav.switchLanguage}
            onClick={onToggleLang}
          >
            <Globe size={22} weight="duotone" aria-hidden="true" />
            <span>{lang.toUpperCase()}</span>
          </button>

          <button
            type="button"
            className="control-btn theme-toggle"
            aria-label={theme === 'dark' ? t.nav.switchToLight : t.nav.switchToDark}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? (
              <Sun size={24} weight="duotone" aria-hidden="true" />
            ) : (
              <Moon size={24} weight="duotone" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <div className="header-user-pill">
              <UserAvatar user={user} />
              <span className="header-user-name" title={user.email || user.username}>
                {displayName}
              </span>
              <button
                type="button"
                className="header-logout-btn"
                aria-label={t.auth.logout}
                title={t.auth.logout}
                onClick={onLogout}
              >
                <SignOut size={20} weight="bold" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="control-btn auth-header-btn"
              onClick={() => onOpenAuth('login')}
            >
              <SignIn size={22} weight="bold" aria-hidden="true" />
              <span className="auth-header-label">{t.auth.openLogin}</span>
            </button>
          )}

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? t.nav.closeMenu : t.nav.openMenu}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? (
              <X size={26} weight="bold" aria-hidden="true" />
            ) : (
              <List size={26} weight="bold" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="mobile-nav" className="mobile-nav" aria-label={t.nav.mobileNav}>
          {renderNavItems()}
          <div className="mobile-auth-row">
            {user ? (
              <>
                <div className="mobile-user-info">
                  <UserAvatar user={user} />
                  <span>{displayName}</span>
                </div>
                <button
                  type="button"
                  className="control-btn"
                  onClick={() => {
                    setMenuOpen(false)
                    onLogout()
                  }}
                >
                  <SignOut size={20} weight="bold" aria-hidden="true" />
                  <span>{t.auth.logout}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="control-btn auth-header-btn mobile-auth-full"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenAuth('login')
                }}
              >
                <SignIn size={22} weight="bold" aria-hidden="true" />
                <span>{t.auth.openLogin}</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  )
}
