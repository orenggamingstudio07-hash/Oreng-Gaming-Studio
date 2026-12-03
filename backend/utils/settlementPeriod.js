export const SETTLEMENT_CYCLES = ['daily', 'weekly', 'bi_weekly', 'monthly']

const toShiftedParts = (date, tzOffsetMinutes = -330) => {
  const offsetMs = -tzOffsetMinutes * 60 * 1000
  const shifted = new Date(date.getTime() + offsetMs)
  return {
    offsetMs,
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
  }
}

const fromShiftedUtc = (offsetMs, year, month, day, hour = 0, min = 0, sec = 0, ms = 0) =>
  new Date(Date.UTC(year, month, day, hour, min, sec, ms) - offsetMs)

const formatShiftedYmd = (date, tzOffsetMinutes = -330) => {
  const { year, month, day } = toShiftedParts(date, tzOffsetMinutes)
  const pad = (n) => String(n).padStart(2, '0')
  return `${year}-${pad(month + 1)}-${pad(day)}`
}

const daysInMonth = (year, month) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

export const buildCustomPeriodKey = (fromDate, toDate, tzOffsetMinutes = -330) => {
  const startKey = fromDate ? formatShiftedYmd(fromDate, tzOffsetMinutes) : 'start'
  const endKey = toDate ? formatShiftedYmd(toDate, tzOffsetMinutes) : 'end'
  return `custom:${startKey}_${endKey}`
}

/**
 * Compute start/end timestamps and a deterministic periodKey for a settlement cycle.
 *
 * @param {'daily'|'weekly'|'bi_weekly'|'monthly'} cycle
 * @param {'current'|'previous'} period
 * @param {Date} now
 * @param {number} tzOffsetMinutes - Same sign convention as Date.prototype.getTimezoneOffset() (IST = -330)
 */
export const getSettlementCycleWindow = (
  cycle = 'monthly',
  period = 'current',
  now = new Date(),
  tzOffsetMinutes = -330
) => {
  const { offsetMs, year, month, day, dayOfWeek } = toShiftedParts(
    now,
    tzOffsetMinutes
  )
  const normalized = SETTLEMENT_CYCLES.includes(cycle) ? cycle : 'monthly'
  const isPrevious = period === 'previous'

  const finalize = (from, to, periodStart, periodEnd, nextSettlementAt) => ({
    from,
    to,
    periodStart,
    periodEnd,
    nextSettlementAt,
    periodKey: `${normalized}:${formatShiftedYmd(periodStart, tzOffsetMinutes)}_${formatShiftedYmd(periodEnd, tzOffsetMinutes)}`,
  })

  if (normalized === 'daily') {
    const targetDay = isPrevious ? day - 1 : day
    const from = fromShiftedUtc(offsetMs, year, month, targetDay, 0, 0, 0, 0)
    const periodEnd = fromShiftedUtc(offsetMs, year, month, targetDay, 23, 59, 59, 999)
    const nextSettlementAt = fromShiftedUtc(offsetMs, year, month, targetDay + 1, 0, 0, 0, 0)
    return finalize(
      from,
      isPrevious ? periodEnd : fromShiftedUtc(offsetMs, year, month, day, 23, 59, 59, 999),
      from,
      periodEnd,
      nextSettlementAt
    )
  }

  if (normalized === 'weekly') {
    const diffToMonday = (dayOfWeek + 6) % 7
    const mondayDay = day - diffToMonday - (isPrevious ? 7 : 0)
    const from = fromShiftedUtc(offsetMs, year, month, mondayDay, 0, 0, 0, 0)
    const periodEnd = fromShiftedUtc(offsetMs, year, month, mondayDay + 6, 23, 59, 59, 999)
    const nextSettlementAt = fromShiftedUtc(offsetMs, year, month, mondayDay + 7, 0, 0, 0, 0)
    return finalize(
      from,
      isPrevious ? periodEnd : fromShiftedUtc(offsetMs, year, month, day, 23, 59, 59, 999),
      from,
      periodEnd,
      nextSettlementAt
    )
  }

  if (normalized === 'bi_weekly') {
    const inFirstHalf = day <= 15
    if (!isPrevious) {
      const startDay = inFirstHalf ? 1 : 16
      const endDay = inFirstHalf ? 15 : daysInMonth(year, month)
      const from = fromShiftedUtc(offsetMs, year, month, startDay, 0, 0, 0, 0)
      const periodEnd = fromShiftedUtc(offsetMs, year, month, endDay, 23, 59, 59, 999)
      const nextSettlementAt = inFirstHalf
        ? fromShiftedUtc(offsetMs, year, month, 16, 0, 0, 0, 0)
        : fromShiftedUtc(offsetMs, year, month + 1, 1, 0, 0, 0, 0)
      return finalize(
        from,
        fromShiftedUtc(offsetMs, year, month, day, 23, 59, 59, 999),
        from,
        periodEnd,
        nextSettlementAt
      )
    }

    if (inFirstHalf) {
      const prevLastDay = daysInMonth(year, month - 1)
      const from = fromShiftedUtc(offsetMs, year, month - 1, 16, 0, 0, 0, 0)
      const periodEnd = fromShiftedUtc(offsetMs, year, month - 1, prevLastDay, 23, 59, 59, 999)
      const nextSettlementAt = fromShiftedUtc(offsetMs, year, month, 1, 0, 0, 0, 0)
      return finalize(from, periodEnd, from, periodEnd, nextSettlementAt)
    }

    const from = fromShiftedUtc(offsetMs, year, month, 1, 0, 0, 0, 0)
    const periodEnd = fromShiftedUtc(offsetMs, year, month, 15, 23, 59, 59, 999)
    const nextSettlementAt = fromShiftedUtc(offsetMs, year, month, 16, 0, 0, 0, 0)
    return finalize(from, periodEnd, from, periodEnd, nextSettlementAt)
  }

  // Monthly
  const targetMonth = isPrevious ? month - 1 : month
  const lastDay = daysInMonth(year, targetMonth)
  const from = fromShiftedUtc(offsetMs, year, targetMonth, 1, 0, 0, 0, 0)
  const periodEnd = fromShiftedUtc(offsetMs, year, targetMonth, lastDay, 23, 59, 59, 999)
  const nextSettlementAt = fromShiftedUtc(offsetMs, year, targetMonth + 1, 1, 0, 0, 0, 0)
  return finalize(
    from,
    isPrevious ? periodEnd : fromShiftedUtc(offsetMs, year, month, day, 23, 59, 59, 999),
    from,
    periodEnd,
    nextSettlementAt
  )
}
