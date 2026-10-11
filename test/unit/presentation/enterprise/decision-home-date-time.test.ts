import { describe, expect, it } from 'vitest'
import {
  homeDateTimeInput,
  homeDateTimeInstant,
} from '@/presentation/enterprise/decision-home-date-time'
describe('작업 기한의 서울 시간 입력', () => {
  it('서울 날짜·시각을 UTC로 정확히 저장하고 다시 엽니다', () => {
    expect(homeDateTimeInstant('2026-10-11T09:10:11')).toBe('2026-10-11T00:10:11.000Z')
    expect(homeDateTimeInput('2026-10-11T00:10:11.000Z')).toBe('2026-10-11T09:10:11')
  })
  it('분 단위·빈 기한과 원본 밀리초를 구분합니다', () => {
    expect(homeDateTimeInstant('')).toBeNull()
    expect(homeDateTimeInstant('2026-10-11T09:10')).toBe('2026-10-11T00:10:00.000Z')
    expect(homeDateTimeInput('2026-10-11T00:10:11.123Z')).toBe('2026-10-11T09:10:11.123')
    expect(homeDateTimeInstant('2026-10-11T09:10:11.123')).toBe('2026-10-11T00:10:11.123Z')
  })
  it('존재하지 않는 날짜·시각과 깨진 원본 시각을 거부합니다', () => {
    expect(() => homeDateTimeInstant('2026-02-30T09:10')).toThrow()
    expect(() => homeDateTimeInstant('2026-10-11T25:10')).toThrow()
    expect(() => homeDateTimeInput('invalid')).toThrow()
  })
})
