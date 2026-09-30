import { describe, expect, it } from 'vitest'
import { planDatasetReplacement } from '@/domain/platform/billing/dataset-replacement'

const head = (
  rangeStart: string,
  rangeEnd: string,
  currentImportId: string,
  completeness: 'complete' | 'partial' = 'complete',
  generation = 1,
) => ({ rangeStart, rangeEnd, currentImportId, completeness, generation })

describe('현재 실적 포인터의 대체 계획(2C 7-4, Task 7.12)', () => {
  it('겹치는 포인터가 없으면 기간마다 generation 1의 새 포인터를 만든다', () => {
    // Act
    const plan = planDatasetReplacement({
      ranges: [{ start: '2026-09-01', end: '2026-09-02' }],
      heads: [head('2026-09-05', '2026-09-06', 'other')],
      completeness: 'complete',
      replace: false,
      expectedCurrentImportIds: [],
    })

    // Assert
    expect(plan).toEqual({
      ok: true,
      replacedImportIds: [],
      removeRangeStarts: [],
      create: [{ start: '2026-09-01', end: '2026-09-02', generation: 1 }],
    })
  })

  it('겹치는 포인터의 현재 배치가 예상과 다르면 changed, 대체를 명시하지 않으면 overlap이다', () => {
    // Arrange
    const base = {
      ranges: [{ start: '2026-09-02', end: '2026-09-03' }],
      heads: [head('2026-09-02', '2026-09-03', 'b'), head('2026-09-01', '2026-09-02', 'a')],
      completeness: 'complete' as const,
    }

    // Act and Assert
    expect(
      planDatasetReplacement({ ...base, replace: true, expectedCurrentImportIds: ['a', 'b'] }),
    ).toEqual({ ok: false, reason: 'changed', currentImportIds: ['b'] })
    expect(
      planDatasetReplacement({ ...base, replace: false, expectedCurrentImportIds: ['b'] }),
    ).toEqual({ ok: false, reason: 'overlap', currentImportIds: ['b'] })
  })

  it('부분 자료는 완전한 포인터를 대체하지 못하고, 대체하면 겹친 포인터를 지우고 generation을 1 올린다', () => {
    // Arrange
    const heads = [
      head('2026-09-01', '2026-09-02', 'a', 'partial', 3),
      head('2026-09-02', '2026-09-03', 'b', 'complete'),
    ]
    const ranges = [{ start: '2026-09-01', end: '2026-10-01' }]

    // Act
    const partial = planDatasetReplacement({
      ranges,
      heads,
      completeness: 'partial',
      replace: true,
      expectedCurrentImportIds: ['b', 'a'],
    })
    const complete = planDatasetReplacement({
      ranges,
      heads,
      completeness: 'complete',
      replace: true,
      expectedCurrentImportIds: ['b', 'a'],
    })

    // Assert
    expect(partial).toEqual({
      ok: false,
      reason: 'partial_over_complete',
      currentImportIds: ['a', 'b'],
    })
    expect(complete).toEqual({
      ok: true,
      replacedImportIds: ['a', 'b'],
      removeRangeStarts: ['2026-09-01', '2026-09-02'],
      create: [{ start: '2026-09-01', end: '2026-10-01', generation: 4 }],
    })
  })
})
