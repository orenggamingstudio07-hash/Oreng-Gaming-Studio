export const DATE_PRESETS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This Week' },
  { id: 'last_week', label: 'Last Week' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'custom', label: 'Custom Range' },
]

const startOfDay = (d) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)

const endOfDay = (d) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

export const toDatetimeLocalValue = (date) => {
  if (!date) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export const getPresetDateRange = (presetId, now = new Date()) => {
  switch (presetId) {
    case 'today': {
      return {
        from: startOfDay(now),
        to: endOfDay(now),
      }
    }
    case 'yesterday': {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
      return {
        from: startOfDay(y),
        to: endOfDay(y),
      }
    }
    case 'this_week': {
      const diffToMonday = (now.getDay() + 6) % 7
      const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - diffToMonday
      )
      return {
        from: startOfDay(monday),
        to: endOfDay(now),
      }
    }
    case 'last_week': {
      const diffToMonday = (now.getDay() + 6) % 7
      const thisMonday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - diffToMonday
      )
      const lastMonday = new Date(
        thisMonday.getFullYear(),
        thisMonday.getMonth(),
        thisMonday.getDate() - 7
      )
      const lastSunday = new Date(
        thisMonday.getFullYear(),
        thisMonday.getMonth(),
        thisMonday.getDate() - 1
      )
      return {
        from: startOfDay(lastMonday),
        to: endOfDay(lastSunday),
      }
    }
    case 'this_month': {
      const first = new Date(
        now.getFullYear(),
        now.getMonth(),
        1,
        0,
        0,
        0,
        0
      )
      return {
        from: first,
        to: endOfDay(now),
      }
    }
    case 'last_month': {
      const first = new Date(
        now.getFullYear(),
        now.getMonth() - 1,
        1,
        0,
        0,
        0,
        0
      )
      const last = new Date(
        now.getFullYear(),
        now.getMonth(),
        0,
        23,
        59,
        59,
        999
      )
      return {
        from: first,
        to: last,
      }
    }
    case 'all':
    default:
      return { from: null, to: null }
  }
}

export const formatRangeLabel = (fromDate, toDate) => {
  if (!fromDate && !toDate) return 'All recorded activity'
  const fmt = (d) =>
    d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  if (fromDate && toDate) {
    const startStr = fmt(fromDate)
    const endStr = fmt(toDate)
    return startStr === endStr ? startStr : `${startStr} – ${endStr}`
  }
  if (fromDate) return `From ${fmt(fromDate)}`
  return `Until ${fmt(toDate)}`
}
