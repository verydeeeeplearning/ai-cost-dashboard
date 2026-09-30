import { InvalidArgumentError } from '@/domain/errors/domain-error'

/** 가격 확인일로부터 경과한 기간의 상태다. 30일 이내는 최신, 31~90일은 확인 필요, 90일 초과는 오래됨이다. */
export type PriceFreshness = 'fresh' | 'check' | 'stale'

const FRESH_DAYS = 30
const CHECK_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** YYYY-MM-DD 달력 날짜를 UTC 자정의 시각으로 바꾼다. 존재하지 않는 날짜는 거부한다. */
function utcDay(value: string): number {
  const match = DATE.exec(value)
  if (match === null) throw new InvalidArgumentError(`날짜는 YYYY-MM-DD 형식이어야 한다: ${value}`)
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const time = Date.UTC(year, month - 1, day)
  const date = new Date(time)
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    throw new InvalidArgumentError(`존재하지 않는 날짜다: ${value}`)
  return time
}

/** 확인일부터 기준일까지 경과한 날 수다. 확인일이 기준일보다 늦으면 0이다. */
export function daysSince(checkedOn: string, today: string): number {
  return Math.max(0, Math.round((utcDay(today) - utcDay(checkedOn)) / DAY_MS))
}

/** 가격 확인일의 신선도다. 확인일은 수집 또는 수동 확인의 조회일이다. */
export function priceFreshnessOf(checkedOn: string, today: string): PriceFreshness {
  const days = daysSince(checkedOn, today)
  if (days <= FRESH_DAYS) return 'fresh'
  return days <= CHECK_DAYS ? 'check' : 'stale'
}

/** 사용한 가격 중 가장 오래된 확인일이다. 머리글은 이 날짜로 선택 조합의 신선도를 표시한다. */
export function oldestCheckedOn(dates: readonly string[]): string | null {
  if (dates.length === 0) return null
  return dates.reduce((oldest, date) => (utcDay(date) < utcDay(oldest) ? date : oldest))
}
