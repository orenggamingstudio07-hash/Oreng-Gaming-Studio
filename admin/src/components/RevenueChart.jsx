import EmptyState from './EmptyState'

function RevenueChart({ data }) {
  if (!data?.length) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 mb-4">Revenue Overview</h3>
        <EmptyState message="No revenue data available yet" />
      </div>
    )
  }

  const values = data.map((d) => Number(d.value || 0))
  const minVal = Math.min(0, ...values)
  const maxVal = Math.max(...values, minVal + 1)
  const range = maxVal - minVal || 1
  const width = 600
  const height = 200
  const padding = 20

  const points = data.map((d, i) => {
    const val = Number(d.value || 0)
    const x =
      data.length === 1
        ? width / 2
        : padding + (i / (data.length - 1)) * (width - padding * 2)
    const y = height - padding - ((val - minVal) / range) * (height - padding * 2)
    return { x, y, ...d, value: val }
  })

  const baselineY = height - padding - ((0 - minVal) / range) * (height - padding * 2)
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`
      : ''

  const step = Math.max(1, Math.ceil(data.length / 7))
  const visibleLabels = data.filter(
    (_, idx) => idx === 0 || idx === data.length - 1 || idx % step === 0
  )

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold text-slate-900">
          Combined Daily Revenue (GGR)
        </h3>
        <span className="text-xs text-slate-500">
          {data.length} day{data.length === 1 ? '' : 's'}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
          const y = height - padding - pct * (height - padding * 2)
          return (
            <line key={pct} x1={padding} y1={y} x2={width - padding} y2={y} stroke="#e2e8f0" strokeWidth="1" />
          )
        })}

        {minVal < 0 && (
          <line
            x1={padding}
            y1={baselineY}
            x2={width - padding}
            y2={baselineY}
            stroke="#94a3b8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#areaGrad)" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
        )}

        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r="4"
            fill={p.value >= 0 ? '#6366f1' : '#ef4444'}
            stroke="#fff"
            strokeWidth="2"
          >
            <title>{`${p.date}: ₹${p.value.toLocaleString('en-IN')}`}</title>
          </circle>
        ))}
      </svg>

      <div className="flex justify-between mt-2 px-1">
        {data.length === 1 ? (
          <span className="mx-auto text-xs text-slate-600 font-medium">
            {data[0].date}: ₹{Number(data[0].value || 0).toLocaleString('en-IN')}
          </span>
        ) : (
          visibleLabels.map((d) => (
            <span key={d.isoDate || d.date} className="text-xs text-slate-500">
              {d.date}
            </span>
          ))
        )}
      </div>
    </div>
  )
}

export default RevenueChart
