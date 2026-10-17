import { expect, it } from 'vitest'
import { decisionPeriodLabel } from '@/presentation/enterprise/decision-period-label'

it('UTC 관측 시각을 기간 시간대에 맞게 표시하고 종료 제외를 보존합니다', () => {
  const period = {
    start: '2026-09-01T00:00:00.000Z',
    end: '2026-10-01T00:00:00.000Z',
    timeZone: 'Asia/Seoul',
  }
  expect(decisionPeriodLabel(period)).toBe(
    '2026-09-01 09:00 ~ 2026-10-01 09:00 · Asia/Seoul · 종료 제외',
  )
  expect(decisionPeriodLabel({ ...period, timeZone: 'UTC' })).toBe(
    '2026-09-01 00:00 ~ 2026-10-01 00:00 · UTC · 종료 제외',
  )
  expect(period.start).toBe('2026-09-01T00:00:00.000Z')
})

it('날짜 경계와 초·밀리초를 버리지 않고 실제 시각을 표시합니다', () => {
  expect(
    decisionPeriodLabel({
      start: '2026-09-01T23:30:05.123Z',
      end: '2026-09-02T01:00:00Z',
      timeZone: 'Asia/Seoul',
    }),
  ).toBe('2026-09-02 08:30:05.123 ~ 2026-09-02 10:00 · Asia/Seoul · 종료 제외')
})
