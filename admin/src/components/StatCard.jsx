function getSparklinePoints(data, trend = 0, title = '') {
  if (Array.isArray(data) && data.length >= 2) return data

  const numericTrend = typeof trend === 'number' ? trend : parseFloat(trend)
  const isUp = !isNaN(numericTrend) ? numericTrend >= 0 : true
  const seed = (title || '').split('').reduce((acc, c, idx) => acc + c.charCodeAt(0) * (idx + 1), 0)

  const base = isUp
    ? [10, 13, 11, 16, 14, 20, 23]
    : [23, 20, 22, 16, 17, 12, 9]

  return base.map((val, i) => {
    const jitter = ((seed * (i + 1) * 9301 + 49297) % 233280) / 233280
    const offset = Math.round((jitter - 0.5) * 4)
    return Math.max(4, val + offset)
  })
}

function MiniChart({ data, color = '#6366f1', isPositive = true }) {
  if (!data || data.length < 2) return null
  const max = Math.max(...data)
  const min = Math.min(...data)
  const range = max - min || 1

  const width = 40
  const height = 16
  const paddingY = 2

  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width
    const y = height - paddingY - ((v - min) / range) * (height - paddingY * 2)
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  })

  const polylinePoints = pts.map((p) => `${p.x},${p.y}`).join(' ')
  const strokeColor = color || (isPositive ? '#10b981' : '#ef4444')

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-9 sm:w-10 h-4 shrink-0 overflow-visible"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />
    </svg>
  )
}

function StatCard({
  title,
  label,
  value,
  trend,
  icon: Icon,
  color = '#6366f1',
  chartData,
  showGraph = true,
  tone,
  className = '',
  onClick,
}) {
  const displayTitle = title || label || ''
  const numericTrend = typeof trend === 'number' ? trend : parseFloat(trend)
  const isPositive = !isNaN(numericTrend) ? numericTrend >= 0 : true
  const sparklineData = showGraph ? getSparklinePoints(chartData, trend, displayTitle) : null

  const valueToneClass =
    tone === 'win'
      ? 'text-emerald-600'
      : tone === 'loss'
        ? 'text-red-600'
        : 'text-slate-900'

  return (
    <div
      onClick={onClick}
      className={`bg-white border border-slate-200/90 rounded-xl p-3 sm:p-3.5 shadow-xs hover:border-slate-300 hover:shadow-sm transition-all flex flex-col justify-between ${onClick ? 'cursor-pointer hover:bg-slate-50/50' : ''
        } ${className}`}
    >
      {/* Row 1: Icon with title, no percentage */}
      <div className="flex items-center gap-2 min-w-0">
        {Icon && (
          <div
            className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${color}18` }}
          >
            <Icon className="w-3.5 h-3.5" style={{ color }} />
          </div>
        )}
        <p className="text-xs font-medium text-slate-500 truncate" title={displayTitle}>
          {displayTitle}
        </p>
      </div>

      {/* Row 2: Count and small graph line */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-0.5">
        <span className={`text-xl font-bold tracking-tight leading-tight whitespace-nowrap ${valueToneClass}`}>
          {value ?? '—'}
        </span>

        {showGraph && sparklineData && (
          <div className="flex items-center shrink-0 ml-auto">
            <MiniChart
              data={sparklineData}
              color={color}
              isPositive={isPositive}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export default StatCard
