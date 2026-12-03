import { useId, useRef, useState } from 'react'
import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react'
import { uploadGameMediaDirect } from '../api/axios'

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

function GameMediaField({
  label,
  name,
  mediaType,
  value,
  gameSlug = '',
  placeholder = 'https://cdn.dmcrms.in/...',
  onChangeUrl,
  onUploadStateChange,
}) {
  const inputId = useId()
  const urlInputId = useId()
  const progressId = useId()
  const fileInputRef = useRef(null)

  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [dragOver, setDragOver] = useState(false)
  const [fileName, setFileName] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [previewError, setPreviewError] = useState(false)

  const handleFile = async (file) => {
    if (!file) return
    setUploadError('')
    setStatusMessage('')

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WEBP, GIF, AVIF, SVG).')
      return
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError('Image exceeds the 10 MB size limit.')
      return
    }

    setFileName(file.name)
    setUploading(true)
    setProgress(0)
    onUploadStateChange?.(mediaType, true)

    try {
      const result = await uploadGameMediaDirect(file, {
        mediaType,
        gameSlug,
        onProgress: (pct) => setProgress(pct),
      })

      setPreviewError(false)
      onChangeUrl(name, result.cdnUrl)
      setProgress(100)
      setStatusMessage(`${label} uploaded to CDN`)
    } catch (err) {
      setUploadError(
        err.response?.data?.message ||
          err.message ||
          'Failed to upload image to S3'
      )
    } finally {
      setUploading(false)
      onUploadStateChange?.(mediaType, false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleClear = () => {
    onChangeUrl(name, '')
    setFileName('')
    setPreviewError(false)
    setUploadError('')
    setStatusMessage('')
    setProgress(0)
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={urlInputId} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        {value && !uploading && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
            Remove
          </button>
        )}
      </div>

      {/* Preview + Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          const droppedFile = e.dataTransfer?.files?.[0]
          if (droppedFile) handleFile(droppedFile)
        }}
        className={`relative rounded-xl border border-dashed transition-colors p-3 bg-white flex flex-col items-center justify-center text-center gap-2 min-h-[140px] ${
          dragOver
            ? 'border-indigo-500 bg-indigo-50/40'
            : 'border-slate-300 hover:border-indigo-400'
        }`}
      >
        {value && !previewError ? (
          <img
            src={value}
            alt={`${label} preview`}
            onError={() => setPreviewError(true)}
            className="max-h-24 w-auto max-w-full rounded-lg object-contain border border-slate-100"
          />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <ImageIcon aria-hidden="true" className="w-5 h-5" />
          </div>
        )}

        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml,image/x-icon"
          disabled={uploading}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="sr-only"
        />

        <label
          htmlFor={inputId}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            uploading
              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
              : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 cursor-pointer'
          }`}
        >
          {uploading ? (
            <>
              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
              Uploading... {progress}%
            </>
          ) : (
            <>
              <Upload aria-hidden="true" className="w-3.5 h-3.5" />
              {value ? 'Replace from device' : 'Upload from device'}
            </>
          )}
        </label>

        <p className="text-[11px] text-slate-400">
          Drop image here or browse (PNG, JPG, WEBP, up to 10 MB)
        </p>

        {fileName && (
          <p
            className="w-full max-w-[220px] truncate text-[11px] text-slate-500"
            title={fileName}
          >
            {fileName}
          </p>
        )}
      </div>

      {/* Native <progress> for S3 upload */}
      {uploading && (
        <div className="space-y-1">
          <label htmlFor={progressId} className="sr-only">
            {label} upload progress
          </label>
          <progress
            id={progressId}
            value={progress > 0 ? progress : undefined}
            max={100}
            className="w-full accent-indigo-600"
          />
        </div>
      )}

      {/* Polite status & error messages */}
      <div role="status" aria-live="polite" className="min-h-[16px]">
        {uploadError && (
          <p className="text-xs text-red-600">{uploadError}</p>
        )}
        {!uploadError && statusMessage && (
          <p className="text-xs text-emerald-700">{statusMessage}</p>
        )}
      </div>

      {/* Editable CDN URL field */}
      <div>
        <input
          id={urlInputId}
          type="url"
          name={name}
          value={value}
          onChange={(e) => {
            setPreviewError(false)
            setUploadError('')
            setStatusMessage('')
            onChangeUrl(name, e.target.value)
          }}
          placeholder={placeholder}
          className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-900 font-mono focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />
      </div>
    </div>
  )
}

export default GameMediaField
