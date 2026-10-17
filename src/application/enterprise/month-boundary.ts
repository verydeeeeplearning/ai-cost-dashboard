import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'

function parts(at: number, timeZone: string) {
  const values = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(at))
  const number = (name: string) => Number(values.find((row) => row.type === name)?.value)
  return {
    year: number('year'),
    month: number('month'),
    day: number('day'),
    hour: number('hour'),
    minute: number('minute'),
    second: number('second'),
  }
}
function utc(value: ReturnType<typeof parts>) {
  const date = new Date(0)
  date.setUTCFullYear(value.year, value.month - 1, value.day)
  date.setUTCHours(value.hour, value.minute, value.second, 0)
  return date.getTime()
}
/** 금액 계산과 별도로 서비스 시간대의 달력 월을 고정 시각에 대응합니다. */
export function enterpriseMonthStart(month: string, timeZone: string) {
  if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new PlatformError('VALIDATION_FAILED')
  const [year, number] = month.split('-').map(Number)
  const target = utc({ year: year!, month: number!, day: 1, hour: 0, minute: 0, second: 0 })
  let instant = target
  // 해당 월의 지역 시간 규칙을 사용하며 존재하지 않는 월 경계를 임의 보정하지 않습니다.
  for (let attempt = 0; attempt < 4; attempt++) {
    const offset = target - utc(parts(instant, timeZone))
    if (offset === 0) return new Date(instant).toISOString()
    instant += offset
  }
  throw new PlatformError('VALIDATION_BLOCKED', 'PREPAYMENT_MONTH_BOUNDARY_UNCONFIRMED')
}
export function enterpriseMonthPosition(at: string, timeZone: string) {
  assertEnterpriseTimestamp(at, 'asOf')
  const value = parts(Date.parse(at), timeZone)
  if (
    value.day !== 1 ||
    value.hour !== 0 ||
    value.minute !== 0 ||
    value.second !== 0 ||
    new Date(at).getUTCMilliseconds() !== 0
  )
    throw new PlatformError('VALIDATION_BLOCKED', 'PREPAYMENT_MONTH_BOUNDARY_UNCONFIRMED')
  return value.year * 12 + value.month - 1
}
