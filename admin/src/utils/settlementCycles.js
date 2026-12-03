export const SETTLEMENT_CYCLES = [
  {
    value: 'daily',
    label: 'Daily',
    description: 'Calculate GGR every 24 hours',
  },
  {
    value: 'weekly',
    label: 'Weekly',
    description: 'Settle accumulated GGR every 7 days',
  },
  {
    value: 'bi_weekly',
    label: 'Bi-weekly',
    description: 'Settle every 15 days',
  },
  {
    value: 'monthly',
    label: 'Monthly',
    description: 'Settle accumulated GGR every month',
  },
]

const CYCLE_MAP = new Map(SETTLEMENT_CYCLES.map((c) => [c.value, c]))

export const getSettlementCycleMeta = (value) => {
  const key = String(value || 'monthly')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  return CYCLE_MAP.get(key) || null
}

export const formatSettlementCycle = (value) =>
  getSettlementCycleMeta(value)?.label || 'Monthly'
