import { describe, expect, it } from 'vitest'
import { completenessOf } from '@/domain/platform/calculations/completeness'

describe('completenessOf', () => {
  const selected = {
    periods: [
      { total: { status: 'calculated' }, cumulative: { status: 'calculated' } },
      { total: { status: 'calculated' }, cumulative: { status: 'calculated' } },
    ],
    cumulative: { status: 'calculated' },
  } as const

  it('기간별 합계나 누적 합계 중 하나라도 미산정이면 incomplete다', () => {
    expect(completenessOf(selected)).toBe('complete')
    expect(
      completenessOf({
        ...selected,
        periods: [{ total: { status: 'unknown' }, cumulative: { status: 'calculated' } }],
      }),
    ).toBe('incomplete')
    expect(completenessOf({ ...selected, cumulative: { status: 'unknown' } })).toBe('incomplete')
  })

  it('적용 불가는 미산정으로 보지 않는다', () => {
    expect(completenessOf({ ...selected, cumulative: { status: 'not_applicable' } })).toBe(
      'complete',
    )
  })
})
