import { describe, expect, it } from 'vitest'
import { enterpriseMonthStart } from '@/application/enterprise/month-boundary'

describe('서비스 시간대의 월 시작 시각', () => {
  it.each([
    ['2026-11', 'Asia/Seoul', '2026-10-31T15:00:00.000Z'],
    ['2026-11', 'UTC', '2026-11-01T00:00:00.000Z'],
    ['2026-03', 'America/New_York', '2026-03-01T05:00:00.000Z'],
    ['2026-07', 'America/New_York', '2026-07-01T04:00:00.000Z'],
    ['2026-11', 'America/New_York', '2026-11-01T04:00:00.000Z'],
    ['2026-11', 'Asia/Kolkata', '2026-10-31T18:30:00.000Z'],
    ['2026-11', 'Pacific/Kiritimati', '2026-10-31T10:00:00.000Z'],
  ])('%s · %s는 브라우저 시간대와 무관하다', (month, timeZone, expected) => {
    expect(enterpriseMonthStart(month, timeZone)).toBe(expected)
  })
  it.each(['2026-00', '2026-13', '2026-11-01', '26-11', '0000-01'])(
    '잘못된 월 %s를 거부한다',
    (month) => {
      expect(() => enterpriseMonthStart(month, 'Asia/Seoul')).toThrow()
    },
  )
})
