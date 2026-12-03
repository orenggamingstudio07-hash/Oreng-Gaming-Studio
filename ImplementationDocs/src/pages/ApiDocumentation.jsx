import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import {
  DocsCallout,
  DocsCodeBlock,
  DocsTable,
} from '../components/docs/DocsComponents'
import {
  ALL_DOC_SLUGS,
  DOCS_NAV,
  DOCS_PAGES,
  DOCS_VERSION,
} from '../components/docs/apiDocsData'

const DEFAULT_SLUG = 'introduction'

function MenuIcon() {
  return (
    <svg
      aria-hidden="true"
      className="docs-icon docs-icon-sm"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="4" x2="20" y1="12" y2="12" />
      <line x1="4" x2="20" y1="6" y2="6" />
      <line x1="4" x2="20" y1="18" y2="18" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      className="docs-icon docs-icon-md"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function ChevronLeftIcon() {
  return (
    <svg
      aria-hidden="true"
      className="docs-icon docs-icon-sm"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg
      aria-hidden="true"
      className="docs-icon docs-icon-sm"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

function DocsNavigation({
  activeSlug,
  onNavigate,
  isMobileDrawer = false,
  onClose,
  closeBtnRef,
}) {
  return (
    <nav
      aria-label={isMobileDrawer ? 'Mobile API Documentation' : 'API Documentation'}
      className="docs-nav"
    >
      <div className="docs-nav-header">
        <Link
          to={`/${DEFAULT_SLUG}`}
          onClick={onNavigate}
          className="docs-brand-link"
        >
          DOCS{' '}
          <span className="docs-version-badge">{`{ ${DOCS_VERSION} }`}</span>
        </Link>

        {isMobileDrawer && (
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close documentation menu"
            className="docs-drawer-close"
          >
            <CloseIcon />
          </button>
        )}
      </div>

      {DOCS_NAV.filter((entry) => entry.type === 'single').map((entry) => {
        const isActive = activeSlug === entry.slug
        return (
          <div key={entry.slug} className="docs-single-link-wrap">
            <NavLink
              to={`/${entry.slug}`}
              onClick={onNavigate}
              aria-current={isActive ? 'page' : undefined}
              className={`docs-single-link ${isActive ? 'is-active' : ''}`}
            >
              {entry.label}
            </NavLink>
          </div>
        )
      })}

      <div className="docs-nav-sections">
        <p className="docs-nav-kicker">ORENG GAMING STUDIO API</p>

        <ul className="docs-nav-groups">
          {DOCS_NAV.filter((entry) => entry.type === 'group').map((group) => (
            <li key={group.number} className="docs-nav-group">
              <p className="docs-nav-group-title">
                <span className="docs-nav-group-num">{group.number}</span>
                <span>{group.title}</span>
              </p>

              <ul className="docs-nav-items">
                {group.items.map((item) => {
                  const isActive = activeSlug === item.slug
                  return (
                    <li key={item.slug}>
                      <NavLink
                        to={`/${item.slug}`}
                        onClick={onNavigate}
                        aria-current={isActive ? 'page' : undefined}
                        className={`docs-nav-item ${isActive ? 'is-active' : ''}`}
                      >
                        <span className="docs-nav-item-num">{item.number}</span>
                        <span className="docs-nav-item-label">{item.label}</span>
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}

function ApiDocumentation() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const drawerRef = useRef(null)
  const scrollerRef = useRef(null)
  const sheetRef = useRef(null)
  const closeBtnRef = useRef(null)
  const hasEnteredRef = useRef(false)

  const activeSlug = slug && DOCS_PAGES[slug] ? slug : DEFAULT_SLUG
  const page = DOCS_PAGES[activeSlug]

  useEffect(() => {
    if (slug && !DOCS_PAGES[slug]) {
      navigate(`/${DEFAULT_SLUG}`, { replace: true })
    }
  }, [slug, navigate])

  useEffect(() => {
    document.title = `${page.subtitle} | Oreng Gaming Studio API Docs`
  }, [page.subtitle])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [activeSlug])

  const closeDrawer = useCallback(() => {
    const drawer = drawerRef.current
    const scroller = scrollerRef.current
    if (!drawer || !drawer.open) return

    if (!scroller || scroller.offsetWidth === 0) {
      hasEnteredRef.current = false
      drawer.close()
      setMobileNavOpen(false)
      return
    }

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches

    if (prefersReducedMotion || !hasEnteredRef.current) {
      hasEnteredRef.current = false
      drawer.close()
      setMobileNavOpen(false)
      return
    }

    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' })
  }, [])

  const openDrawer = useCallback(async () => {
    const drawer = drawerRef.current
    const scroller = scrollerRef.current
    if (!drawer || !scroller || drawer.open) return

    hasEnteredRef.current = false
    drawer.showModal()
    closeBtnRef.current?.focus({ preventScroll: true })

    if (!CSS.supports('scroll-initial-target', 'nearest')) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' })
      await new Promise((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))
      )
      if (!drawer.open) return
    }

    scroller.scrollTo({ left: 0, behavior: 'auto' })
    if (!CSS.supports('animation-timeline: scroll()')) {
      drawer.style.setProperty('--drawer-backdrop', '1')
    }
  }, [])

  useEffect(() => {
    const drawer = drawerRef.current
    const scroller = scrollerRef.current
    const sheet = sheetRef.current
    if (!drawer || !scroller || !sheet) return undefined

    const visibleThreshold = 1 / Math.max(window.innerWidth, 1)
    const observer = new IntersectionObserver(
      (entries) => {
        if (!drawer.open) return
        const entry = entries.at(-1)
        if (!entry) return

        if (entry.intersectionRatio >= visibleThreshold) {
          hasEnteredRef.current = true
        }
        if (entry.intersectionRatio === 1) {
          setMobileNavOpen(true)
        }
        if (
          entry.intersectionRatio < visibleThreshold &&
          hasEnteredRef.current
        ) {
          hasEnteredRef.current = false
          drawer.close()
          setMobileNavOpen(false)
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] }
    )

    observer.observe(sheet)

    let removeScrollFallback = null
    if (!CSS.supports('animation-timeline: scroll()')) {
      const handleScroll = () => {
        const width = sheet.offsetWidth || 1
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / width))
        drawer.style.setProperty('--drawer-backdrop', String(ratio))
      }
      scroller.addEventListener('scroll', handleScroll, { passive: true })
      removeScrollFallback = () =>
        scroller.removeEventListener('scroll', handleScroll)
    }

    const desktopMedia = window.matchMedia('(min-width: 768px)')
    const handleViewportChange = (event) => {
      if (event.matches && drawer.open) {
        hasEnteredRef.current = false
        drawer.close()
        setMobileNavOpen(false)
      }
    }
    desktopMedia.addEventListener('change', handleViewportChange)

    return () => {
      observer.disconnect()
      if (removeScrollFallback) removeScrollFallback()
      desktopMedia.removeEventListener('change', handleViewportChange)
    }
  }, [])

  const handleDrawerClick = (event) => {
    if (sheetRef.current && !sheetRef.current.contains(event.target)) {
      closeDrawer()
    }
  }

  const handleDrawerCancel = (event) => {
    if (event.cancelable) {
      event.preventDefault()
      closeDrawer()
    }
  }

  const handleDrawerNativeClose = () => {
    hasEnteredRef.current = false
    setMobileNavOpen(false)
  }

  const currentIndex = ALL_DOC_SLUGS.findIndex(
    (item) => item.slug === activeSlug
  )
  const prevPage = currentIndex > 0 ? ALL_DOC_SLUGS[currentIndex - 1] : null
  const nextPage =
    currentIndex >= 0 && currentIndex < ALL_DOC_SLUGS.length - 1
      ? ALL_DOC_SLUGS[currentIndex + 1]
      : null

  return (
    <div className="docs-surface">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {/* Mobile top bar */}
      <header className="docs-mobile-bar">
        <Link to={`/${DEFAULT_SLUG}`} className="docs-brand-link">
          DOCS{' '}
          <span className="docs-version-badge">{`{ ${DOCS_VERSION} }`}</span>
        </Link>
        <button
          type="button"
          onClick={openDrawer}
          aria-expanded={mobileNavOpen}
          aria-controls="docs-mobile-drawer"
          className="docs-menu-trigger"
        >
          <MenuIcon />
          <span>{page.subtitle}</span>
        </button>
      </header>

      {/* Mobile slide-over navigation drawer */}
      <dialog
        ref={drawerRef}
        id="docs-mobile-drawer"
        aria-label="API Documentation menu"
        className="docs-drawer"
        onClick={handleDrawerClick}
        onCancel={handleDrawerCancel}
        onClose={handleDrawerNativeClose}
      >
        <div ref={scrollerRef} className="docs-drawer-scroller">
          <div ref={sheetRef} className="docs-drawer-sheet">
            <DocsNavigation
              activeSlug={activeSlug}
              isMobileDrawer
              onClose={closeDrawer}
              onNavigate={closeDrawer}
              closeBtnRef={closeBtnRef}
            />
          </div>
        </div>
      </dialog>

      <div className="docs-shell">
        {/* Desktop persistent sidebar */}
        <aside className="docs-sidebar">
          <DocsNavigation activeSlug={activeSlug} />
        </aside>

        {/* Main documentation content */}
        <main id="main-content" className="docs-main">
          <div className="docs-topbar" aria-hidden="true" />

          <article className="docs-article">
            <header className="docs-article-header">
              <h1 id="page-heading" tabIndex={-1} className="docs-title">
                {page.groupTitle}
              </h1>
              <h2 className="docs-subtitle">{page.subtitle}</h2>
            </header>

            {page.intro && <p className="docs-intro">{page.intro}</p>}

            {page.highlightLine && (
              <p className="docs-highlight-line">{page.highlightLine}</p>
            )}

            <div className="docs-blocks">
              {page.blocks.map((block, index) => {
                if (block.type === 'table') {
                  return (
                    <DocsTable
                      key={`${activeSlug}-table-${index}`}
                      caption={block.caption}
                      columns={block.columns}
                      rows={block.rows}
                    />
                  )
                }
                if (block.type === 'callout') {
                  return (
                    <DocsCallout
                      key={`${activeSlug}-callout-${index}`}
                      title={block.title}
                      text={block.text}
                    />
                  )
                }
                return (
                  <DocsCodeBlock
                    key={`${activeSlug}-code-${index}`}
                    label={block.label}
                    copyLabel={block.copyLabel}
                    content={block.content}
                    kind={block.kind}
                  />
                )
              })}
            </div>

            <footer
              className="docs-pagination"
              aria-label="Documentation pagination"
            >
              {prevPage ? (
                <Link to={`/${prevPage.slug}`} className="docs-page-link">
                  <ChevronLeftIcon />
                  <span>{prevPage.label}</span>
                </Link>
              ) : (
                <span />
              )}

              {nextPage && (
                <Link to={`/${nextPage.slug}`} className="docs-page-link">
                  <span>{nextPage.label}</span>
                  <ChevronRightIcon />
                </Link>
              )}
            </footer>
          </article>
        </main>
      </div>
    </div>
  )
}

export default ApiDocumentation
