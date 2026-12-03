import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Menu, X } from 'lucide-react'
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

function ApiDocumentation() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const activeSlug = slug && DOCS_PAGES[slug] ? slug : DEFAULT_SLUG
  const page = DOCS_PAGES[activeSlug]

  useEffect(() => {
    if (slug && !DOCS_PAGES[slug]) {
      navigate(`/api-docs/${DEFAULT_SLUG}`, { replace: true })
    }
  }, [slug, navigate])

  useEffect(() => {
    const previousTitle = document.title
    document.title = `${page.subtitle} | API Docs`
    return () => {
      document.title = previousTitle
    }
  }, [page.subtitle])

  const currentIndex = ALL_DOC_SLUGS.findIndex((item) => item.slug === activeSlug)
  const prevPage = currentIndex > 0 ? ALL_DOC_SLUGS[currentIndex - 1] : null
  const nextPage =
    currentIndex >= 0 && currentIndex < ALL_DOC_SLUGS.length - 1
      ? ALL_DOC_SLUGS[currentIndex + 1]
      : null

  const renderNavContent = () => (
    <nav aria-label="API Documentation" className="flex flex-col h-full">
      {/* Top DOCS { version } bar */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-[#1f1f23] shrink-0">
        <Link
          to={`/api-docs/${DEFAULT_SLUG}`}
          onClick={() => setMobileNavOpen(false)}
          className="text-sm font-semibold tracking-wide text-white"
        >
          DOCS <span className="text-amber-400 font-mono">{`{ ${DOCS_VERSION} }`}</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close documentation menu"
          className="md:hidden p-1.5 rounded text-neutral-400 hover:text-white"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      {/* Changelog link */}
      {DOCS_NAV.filter((entry) => entry.type === 'single').map((entry) => {
        const isActive = activeSlug === entry.slug
        return (
          <div key={entry.slug} className="border-b border-[#1f1f23]">
            <NavLink
              to={`/api-docs/${entry.slug}`}
              onClick={() => setMobileNavOpen(false)}
              aria-current={isActive ? 'page' : undefined}
              className={`block px-4 py-2.5 text-xs text-center transition-colors ${
                isActive
                  ? 'bg-[#0b1629] text-white font-medium border-y border-blue-700/80'
                  : 'text-neutral-300 hover:text-white hover:bg-[#111216]'
              }`}
            >
              {entry.label}
            </NavLink>
          </div>
        )
      })}

      {/* Sections list */}
      <div className="flex-1 overflow-y-auto py-4 px-2 space-y-5">
        <p className="px-2.5 text-[10px] font-semibold tracking-wider uppercase text-neutral-500">
          GAMES SERVICES API
        </p>

        <ul className="space-y-4">
          {DOCS_NAV.filter((entry) => entry.type === 'group').map((group) => (
            <li key={group.number} className="space-y-1">
              <p className="px-2.5 text-xs font-medium text-neutral-200 flex items-center gap-2">
                <span className="text-neutral-500 font-mono">{group.number}</span>
                <span>{group.title}</span>
              </p>

              <ul className="space-y-0.5 pt-0.5">
                {group.items.map((item) => {
                  const isActive = activeSlug === item.slug
                  return (
                    <li key={item.slug}>
                      <NavLink
                        to={`/api-docs/${item.slug}`}
                        onClick={() => setMobileNavOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex items-center gap-2 pl-5 pr-2.5 py-1.5 text-xs transition-colors ${
                          isActive
                            ? 'bg-[#0b1629] text-white font-medium border border-blue-700/80'
                            : 'text-neutral-400 hover:text-neutral-100 hover:bg-[#111216] border border-transparent'
                        }`}
                      >
                        <span
                          className={`font-mono text-[11px] ${
                            isActive ? 'text-blue-400' : 'text-neutral-500'
                          }`}
                        >
                          {item.number}
                        </span>
                        <span className="truncate">{item.label}</span>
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

  return (
    <div className="docs-surface -m-6 min-h-[calc(100vh-4rem)] flex flex-col md:flex-row">
      {/* Mobile top bar for switching doc pages */}
      <div className="md:hidden flex items-center justify-between px-4 h-12 border-b border-[#1f1f23] bg-black">
        <span className="text-sm font-semibold text-white">
          DOCS <span className="text-amber-400 font-mono">{`{ ${DOCS_VERSION} }`}</span>
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          aria-expanded={mobileNavOpen}
          aria-label="Toggle documentation menu"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#26262a] bg-[#111214] text-xs text-neutral-200"
        >
          <Menu aria-hidden="true" className="w-3.5 h-3.5" />
          {page.subtitle}
        </button>
      </div>

      {/* Mobile collapsible nav */}
      {mobileNavOpen && (
        <div className="md:hidden border-b border-[#1f1f23] bg-black">
          {renderNavContent()}
        </div>
      )}

      {/* Desktop left docs sidebar */}
      <aside className="hidden md:block w-56 lg:w-60 shrink-0 border-r border-[#1f1f23] bg-black sticky top-0 self-start min-h-[calc(100vh-4rem)]">
        {renderNavContent()}
      </aside>

      {/* Right content area */}
      <div className="flex-1 min-w-0 flex flex-col bg-black">
        {/* Top rule matching sidebar header height */}
        <div className="hidden md:block h-12 border-b border-[#1f1f23] shrink-0" />

        <article className="flex-1 px-5 py-6 md:px-10 md:py-8 max-w-5xl w-full space-y-6">
          <header className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-white">
              {page.groupTitle}
            </h1>
            <h2 className="text-xs font-normal text-neutral-400">
              {page.subtitle}
            </h2>
          </header>

          {page.intro && (
            <p className="text-sm text-neutral-200 leading-relaxed">{page.intro}</p>
          )}

          {page.highlightLine && (
            <p className="font-mono text-sm text-neutral-100 break-all">
              {page.highlightLine}
            </p>
          )}

          <div className="space-y-6">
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

          {/* Concise Prev / Next navigation */}
          <footer className="pt-8 mt-8 border-t border-[#1f1f23] flex items-center justify-between gap-4">
            {prevPage ? (
              <Link
                to={`/api-docs/${prevPage.slug}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#26262a] bg-[#0b0b0e] hover:border-blue-700/80 text-xs text-neutral-300 hover:text-white transition-colors"
              >
                <ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{prevPage.label}</span>
              </Link>
            ) : (
              <span />
            )}

            {nextPage && (
              <Link
                to={`/api-docs/${nextPage.slug}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#26262a] bg-[#0b0b0e] hover:border-blue-700/80 text-xs text-neutral-300 hover:text-white transition-colors"
              >
                <span>{nextPage.label}</span>
                <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
              </Link>
            )}
          </footer>
        </article>
      </div>
    </div>
  )
}

export default ApiDocumentation
