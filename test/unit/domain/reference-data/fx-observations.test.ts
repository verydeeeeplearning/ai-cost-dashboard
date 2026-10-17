import { describe, expect, it } from 'vitest'
import { assessFxObservations } from '@/domain/reference-data/fx-observations'

const value = (asOf: string, rate = '1400') => ({
  from: 'USD',
  to: 'KRW',
  provider: 'ECB',
  asOf,
  rate,
})
describe('환율 관측의 영업일과 정정', () => {
  it('휴일에 반복한 과거 관측과 다음 영업일의 새 값은 그대로 구분한다', () => {
    const past = [value('2026-10-08'), value('2026-10-09')]
    expect(
      assessFxObservations([...past, value('2026-10-12', '1401')], past, '2026-10-12'),
    ).toBeNull()
    expect(assessFxObservations(past, past, '2026-10-11')).toBeNull()
  })
  it('과거 정정·미래 관측·동일 일자의 충돌·제공자 변경은 보류한다', () => {
    const past = [value('2026-10-09')]
    expect(assessFxObservations([value('2026-10-09', '1401')], past, '2026-10-12')).toBe(
      'HISTORICAL_CORRECTION_REVIEW_REQUIRED',
    )
    expect(assessFxObservations([value('2026-10-13')], past, '2026-10-12')).toBe('FX_DATE_INVALID')
    expect(
      assessFxObservations([value('2026-10-12'), value('2026-10-12', '1401')], past, '2026-10-12'),
    ).toBe('FX_CONFLICTING_OBSERVATIONS')
    expect(
      assessFxObservations([{ ...value('2026-10-12'), provider: 'other' }], past, '2026-10-12'),
    ).toBe('FX_SERIES_CHANGED')
  })
})
