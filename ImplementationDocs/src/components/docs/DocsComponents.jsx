import { useEffect, useId, useRef, useState } from 'react'

function CopyIcon() {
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
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      className="docs-icon docs-icon-sm docs-icon-success"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function highlightJsonLine(line) {
  const tokenRegex =
    /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?/g
  const parts = []
  let lastIndex = 0
  let match

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index))
    }

    const [full, strToken, colon, boolToken] = match
    const key = `${match.index}-${full}`

    if (strToken && colon) {
      parts.push(
        <span key={`${key}-k`} className="tok-key">
          {strToken}
        </span>
      )
      parts.push(
        <span key={`${key}-c`} className="tok-colon">
          {colon}
        </span>
      )
    } else if (strToken) {
      parts.push(
        <span key={`${key}-s`} className="tok-str">
          {strToken}
        </span>
      )
    } else if (boolToken) {
      parts.push(
        <span key={`${key}-b`} className="tok-bool">
          {boolToken}
        </span>
      )
    } else {
      parts.push(
        <span key={`${key}-n`} className="tok-num">
          {full}
        </span>
      )
    }

    lastIndex = tokenRegex.lastIndex
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex))
  }

  return parts.length ? parts : line
}

function renderCodeContent(content, kind) {
  if (kind === 'json') {
    return highlightJsonLine(content)
  }

  if (kind === 'http') {
    const lines = content.split('\n')
    return lines.map((line, index) => {
      const trimmed = line.trim()
      const isJson = trimmed.startsWith('{') || trimmed.startsWith('[')
      return (
        <span key={index}>
          {isJson ? highlightJsonLine(line) : line}
          {index < lines.length - 1 ? '\n' : ''}
        </span>
      )
    })
  }

  return content
}

function legacyCopyFallback(text) {
  const previousFocus = document.activeElement
  const field = Object.assign(document.createElement('textarea'), { value: text })
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0'
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus({ preventScroll: true })
    }
  }
}

let lastCopyAnnouncement = ''

export function DocsCodeBlock({ label, copyLabel, content, kind = 'plain' }) {
  const [copyState, setCopyState] = useState('idle') // 'idle' | 'copied' | 'failed'
  const [statusAnnouncement, setStatusAnnouncement] = useState('')
  const timerRef = useRef(null)
  const labelId = useId()

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const announceStatus = (nextState) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
    }

    setCopyState(nextState)

    // Append NBSP on identical back-to-back messages so VoiceOver announces repeats.
    let msg = nextState === 'copied' ? 'Copied' : 'Copy failed'
    if (msg === lastCopyAnnouncement) {
      msg = `${msg}\u00A0`
    }
    lastCopyAnnouncement = msg

    setStatusAnnouncement('')
    window.requestAnimationFrame(() => {
      setStatusAnnouncement(msg)
    })

    timerRef.current = window.setTimeout(() => {
      setCopyState('idle')
      setStatusAnnouncement('')
    }, 1800)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      announceStatus('copied')
    } catch {
      try {
        if (legacyCopyFallback(content)) {
          announceStatus('copied')
          return
        }
      } catch {
        // Fall through to failed status
      }
      announceStatus('failed')
    }
  }

  const contextSuffix = copyLabel
    ? copyLabel.replace(/^Copy\s+/i, '')
    : label
      ? label.replace(/[:\s]+$/, '')
      : 'code snippet'

  return (
    <div className="docs-block">
      {label && (
        <p id={labelId} className="docs-block-label">
          {label}
        </p>
      )}
      <div className="docs-code-card">
        <div className="docs-copy-control">
          <button
            type="button"
            onClick={handleCopy}
            data-copied={copyState === 'copied' ? '' : undefined}
            data-failed={copyState === 'failed' ? '' : undefined}
            className="docs-copy-btn"
          >
            {copyState === 'copied' ? (
              <>
                <CheckIcon />
                <span>Copied</span>
              </>
            ) : copyState === 'failed' ? (
              <span>Failed</span>
            ) : (
              <>
                <CopyIcon />
                <span>Copy</span>
              </>
            )}
            <span className="visually-hidden"> {contextSuffix}</span>
          </button>
          <span className="visually-hidden" role="status">
            {statusAnnouncement}
          </span>
        </div>

        <pre
          tabIndex={0}
          aria-labelledby={label ? labelId : undefined}
          aria-label={label ? undefined : 'Code example'}
          className="docs-pre"
        >
          <code>{renderCodeContent(content, kind)}</code>
        </pre>
      </div>
    </div>
  )
}

function renderDescription(row) {
  if (!row.highlight || typeof row.description !== 'string') {
    return row.description
  }
  const idx = row.description.indexOf(row.highlight)
  if (idx === -1) return row.description

  return (
    <>
      {row.description.slice(0, idx)}
      <strong className="docs-highlight-val">{row.highlight}</strong>
      {row.description.slice(idx + row.highlight.length)}
    </>
  )
}

export function DocsCallout({ title = 'Important:', text }) {
  return (
    <div role="note" className="docs-callout">
      <strong>{title}</strong> {text}
    </div>
  )
}

export function DocsTable({ caption, columns, rows }) {
  const captionId = useId()

  return (
    <div className="docs-block">
      {caption && (
        <p id={captionId} className="docs-block-label">
          {caption}
        </p>
      )}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={caption ? captionId : undefined}
        aria-label={caption ? undefined : 'Specification table'}
        className="docs-table-wrapper"
      >
        <table className="docs-table">
          <caption className="visually-hidden">
            {caption || 'Specification table'}
          </caption>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} scope="col">
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row[columns[0].key] || rowIndex}>
                {columns.map((col, colIndex) => {
                  const rawValue = row[col.key]
                  let cellContent = rawValue

                  if (col.key === 'mandatory') {
                    cellContent =
                      rawValue === 'YES' ? (
                        <span className="docs-badge-yes">YES</span>
                      ) : (
                        <span className="docs-badge-no">NO</span>
                      )
                  } else if (col.key === 'description') {
                    cellContent = renderDescription(row)
                  } else if (col.key === 'endpoint' || col.key === 'code') {
                    cellContent = <code className="docs-inline-code">{rawValue}</code>
                  }

                  if (colIndex === 0) {
                    return (
                      <th key={col.key} scope="row">
                        {cellContent}
                      </th>
                    )
                  }

                  return (
                    <td key={col.key} data-label={col.label}>
                      {cellContent}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
