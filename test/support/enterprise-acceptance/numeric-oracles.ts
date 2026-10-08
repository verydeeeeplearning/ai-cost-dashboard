import { createHash } from 'node:crypto'

/** 제품 Decimal·엔진·canonical mapper에 의존하지 않는 정수·유리수 오라클. */
export function sum(values: readonly bigint[]): bigint {
  return values.reduce((total, value) => total + value, 0n)
}
export function rational(numerator: bigint, denominator: bigint, places = 12): string {
  if (denominator <= 0n) throw new Error('양의 분모가 필요합니다.')
  const sign = numerator < 0n ? '-' : ''
  const n = numerator < 0n ? -numerator : numerator
  const scale = 10n ** BigInt(places)
  const rounded = (n * scale * 2n + denominator) / (denominator * 2n)
  const whole = rounded / scale
  const fractional = String(rounded % scale)
    .padStart(places, '0')
    .replace(/0+$/, '')
  return sign + whole + (fractional ? '.' + fractional : '')
}
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sorted(v)]),
    )
  return value
}
export const stableJson = (value: unknown): string => JSON.stringify(sorted(value))
export const digest = (value: unknown): string =>
  createHash('sha256').update(stableJson(value), 'utf8').digest('hex')

export const recurringWon = [
  12_000_000n,
  4_000_000n,
  20_000_000n,
  3_000_000n,
  1_000_000n,
  2_000_000n,
  9_000_000n,
  1_000_000n,
] as const
export const ledgerOracle = {
  period: sum(recurringWon) + (24_000_000n + 6_000_000n) / 12n,
  trainingUnknownPartial: sum(recurringWon) + 24_000_000n / 12n,
  cash: sum(recurringWon) + 24_000_000n + 6_000_000n,
}
export function laborOracle(acceptedPerThousand: bigint, review = 3n, operations = 4800n) {
  const demand = 20_000n,
    accepted = (demand * acceptedPerThousand) / 1000n
  const baseline = demand * 8n
  const alternative = demand * review + accepted * 3n + (demand - accepted) * 8n + operations
  return { baseline, alternative, delta: baseline - alternative }
}
export const callsOracle = {
  calls: (20_000n * 11n) / 10n,
  inputTokens: ((20_000n * 11n) / 10n) * 3000n,
  outputTokens: ((20_000n * 11n) / 10n) * 500n,
  priceWon: 66n * 2000n + 11n * 8000n,
}
export const portfolioOracle = {
  cash: sum([4_000_000n, 3_000_000n, 3_000_000n]),
  minutes: sum([3600n, 1800n, 2400n]),
}
