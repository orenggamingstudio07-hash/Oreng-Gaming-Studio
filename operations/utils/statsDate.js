const DEFAULT_TZ_OFFSET_MINUTES = -330 // IST (UTC+05:30), matches backend settlementPeriod.js
const DEFAULT_RETENTION_DAYS = 7
const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const VALID_STATUSES = ['created', 'active', 'closed', 'expired', 'failed']

export const UNASSIGNED_GAME_CODE = 'UNASSIGNED'

export const getStatsTzOffsetMinutes = () => {
  const parsed = Number(process.env.STATS_TZ_OFFSET_MINUTES)
  return Number.isFinite(parsed) ? parsed : DEFAULT_TZ_OFFSET_MINUTES
}

export const getRetentionDays = () => {
  const parsed = Number(process.env.SESSION_RETENTION_DAYS)
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_RETENTION_DAYS
  return Math.floor(parsed)
}

export const getReportingDayKey = (
  date = new Date(),
  tzOffsetMinutes = getStatsTzOffsetMinutes()
) => {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null

  const offsetMs = -tzOffsetMinutes * 60 * 1000
  const shifted = new Date(d.getTime() + offsetMs)
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const getReportingDayWindow = (
  dayKey,
  tzOffsetMinutes = getStatsTzOffsetMinutes()
) => {
  const match = DAY_KEY_RE.exec(String(dayKey || '').trim())
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const offsetMs = -tzOffsetMinutes * 60 * 1000

  return {
    dateStart: new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - offsetMs),
    dateEnd: new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - offsetMs),
  }
}

export const shiftDayKey = (dayKey, deltaDays) => {
  const match = DAY_KEY_RE.exec(String(dayKey || '').trim())
  if (!match) return null
  const utcDate = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays)
  )
  return utcDate.toISOString().slice(0, 10)
}

export const parseInputToDayKey = (
  value,
  tzOffsetMinutes = getStatsTzOffsetMinutes()
) => {
  if (!value) return null
  const str = String(value).trim()
  if (DAY_KEY_RE.test(str)) return str
  const parsed = new Date(str)
  if (Number.isNaN(parsed.getTime())) return null
  return getReportingDayKey(parsed, tzOffsetMinutes)
}

export const buildDayRangeFilter = (
  from,
  to,
  field = 'date',
  tzOffsetMinutes = getStatsTzOffsetMinutes()
) => {
  const range = {}
  const fromDay = parseInputToDayKey(from, tzOffsetMinutes)
  const toDay = parseInputToDayKey(to, tzOffsetMinutes)
  if (fromDay) range.$gte = fromDay
  if (toDay) range.$lte = toDay
  return Object.keys(range).length ? { [field]: range } : {}
}

export const getRetentionWindow = (
  now = new Date(),
  retentionDays = getRetentionDays(),
  tzOffsetMinutes = getStatsTzOffsetMinutes()
) => {
  const todayKey = getReportingDayKey(now, tzOffsetMinutes)
  const keepFromDayKey = shiftDayKey(todayKey, -(retentionDays - 1))
  const window = getReportingDayWindow(keepFromDayKey, tzOffsetMinutes)
  return {
    retentionDays,
    todayKey,
    keepFromDayKey,
    cutoffDate: window.dateStart,
  }
}

export const formatChartDateLabel = (dayKey) => {
  const d = new Date(`${dayKey}T00:00:00.000Z`)
  if (Number.isNaN(d.getTime())) return dayKey
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  })
}

export const normalizeGameCode = (value) => {
  if (value === undefined || value === null) return UNASSIGNED_GAME_CODE
  const trimmed = String(value).trim()
  return trimmed ? trimmed.toUpperCase() : UNASSIGNED_GAME_CODE
}

export const normalizeGid = (value) => {
  if (value === undefined || value === null) return null
  const trimmed = String(value).trim()
  return trimmed ? trimmed.toUpperCase() : null
}

export const normalizePartnerCode = (value) => {
  if (value === undefined || value === null) return 'UNKNOWN'
  const trimmed = String(value).trim()
  return trimmed ? trimmed.toUpperCase() : 'UNKNOWN'
}

export const resolvePlayerIdentity = (source = {}) => {
  const userId =
    source.user_id !== undefined &&
    source.user_id !== null &&
    String(source.user_id).trim()
      ? String(source.user_id).trim()
      : null
  const username =
    source.username !== undefined &&
    source.username !== null &&
    String(source.username).trim()
      ? String(source.username).trim()
      : null
  const playerKey = userId || username || 'unknown'
  return {
    userId,
    username: username || playerKey,
    playerKey,
  }
}

export const isValidSessionStatus = (status) =>
  VALID_STATUSES.includes(String(status || '').toLowerCase())

export const classifyRoundResult = (eventData = {}) => {
  const bet = Number(eventData.bet || 0)
  const win = Number(eventData.win || 0)
  const ttype = Number(eventData.ttype || 1)

  if (ttype === 2 || eventData.game_type === 'refund') return 'DRAW'
  if (win > bet) return 'WIN'
  if (bet > 0 && win < bet) return 'LOSS'
  if (bet > 0 && win === bet) return 'DRAW'
  return 'UNKNOWN'
}
