import { useEffect, useState } from 'react'
import { BookOpenText, GraduationCap, List, X } from '@phosphor-icons/react'
import './Header.css'

const NAV_ITEMS = [
  { id: 'vocabulary', label: 'Vocabulary', href: '#vocabulary', Icon: BookOpenText },
  { id: 'lesson', label: 'Lesson', href: '#lesson', Icon: GraduationCap },
]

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

export default function Header({ activeTab, onSelectTab }) {
  const [menuOpen, setMenuOpen] = useState(false)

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
    return NAV_ITEMS.map(({ id, label, href, Icon }) => {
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

        <nav className="desktop-nav" aria-label="Primary navigation">
          {renderNavItems()}
        </nav>

        <button
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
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

      {menuOpen && (
        <nav id="mobile-nav" className="mobile-nav" aria-label="Mobile navigation">
          {renderNavItems()}
        </nav>
      )}
    </header>
  )
}
