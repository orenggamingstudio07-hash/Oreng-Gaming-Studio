import { useId, useState } from 'react'
import { Check, Copy } from 'lucide-react'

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
        <span key={`${key}-k`} className="text-sky-400">
          {strToken}
        </span>
      )
      parts.push(
        <span key={`${key}-c`} className="text-neutral-400">
          {colon}
        </span>
      )
    } else if (strToken) {
      parts.push(
        <span key={`${key}-s`} className="text-emerald-400">
          {strToken}
        </span>
      )
    } else if (boolToken) {
      parts.push(
        <span key={`${key}-b`} className="text-sky-300">
          {boolToken}
        </span>
      )
    } else {
      parts.push(
        <span key={`${key}-n`} className="text-amber-400">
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

export function DocsCodeBlock({ label, copyLabel, content, kind = 'plain' }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-2">
      {label && <p className="text-xs text-neutral-400">{label}</p>}
      <div className="relative group rounded-sm border border-[#26262a] bg-[#111214]">
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copyLabel || `Copy ${label || 'code snippet'}`}
          className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#1c1d21] text-neutral-300 hover:text-white border border-[#2f3036] transition-colors"
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="w-3 h-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="w-3 h-3" />
              Copy
            </>
          )}
        </button>
        <pre className="m-0 overflow-x-auto px-4 py-3.5 pr-20 font-mono text-xs leading-relaxed text-neutral-200">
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
      <strong className="font-semibold text-white">{row.highlight}</strong>
      {row.description.slice(idx + row.highlight.length)}
    </>
  )
}

export function DocsCallout({ title = 'Important:', text }) {
  return (
    <div
      role="note"
      className="rounded-sm border border-amber-300/80 bg-[#fef3c7] px-4 py-3 text-xs leading-relaxed text-amber-950"
    >
      <strong className="font-semibold">{title}</strong> {text}
    </div>
  )
}

export function DocsTable({ caption, columns, rows }) {
  const captionId = useId()

  return (
    <div className="space-y-2">
      {caption && (
        <p id={captionId} className="text-xs text-neutral-400">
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
          <caption className="sr-only">{caption || 'Specification table'}</caption>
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
                        <span className="font-semibold text-rose-500">YES</span>
                      ) : (
                        <span className="text-neutral-300">NO</span>
                      )
                  } else if (col.key === 'description') {
                    cellContent = renderDescription(row)
                  } else if (col.key === 'endpoint' || col.key === 'code') {
                    cellContent = (
                      <code className="font-mono text-xs text-sky-300">{rawValue}</code>
                    )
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
