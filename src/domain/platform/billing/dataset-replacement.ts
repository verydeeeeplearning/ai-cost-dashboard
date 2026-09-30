/** 현재 실적 포인터 1개의 상태다. */
export interface DatasetHeadState {
  readonly rangeStart: string
  readonly rangeEnd: string
  readonly currentImportId: string
  readonly completeness: 'complete' | 'partial'
  readonly generation: number
}

/** 새 배치가 현재 자료로 만들 기간이다. [start, end) UTC 날짜다. */
export interface DatasetRange {
  readonly start: string
  readonly end: string
}

export interface DatasetReplacementInput {
  readonly ranges: readonly DatasetRange[]
  /** 같은 자료 키에서 새 배치의 전체 기간과 겹치는 현재 포인터다. */
  readonly heads: readonly DatasetHeadState[]
  readonly completeness: 'complete' | 'partial'
  readonly replace: boolean
  readonly expectedCurrentImportIds: readonly string[]
}

export type DatasetReplacementPlan =
  | {
      readonly ok: true
      readonly replacedImportIds: readonly string[]
      readonly removeRangeStarts: readonly string[]
      readonly create: readonly (DatasetRange & { readonly generation: number })[]
    }
  | {
      readonly ok: false
      /** changed는 예상과 다른 현재 배치, overlap은 대체 미지정, partial_over_complete는 부분 자료의 완전 자료 대체다. */
      readonly reason: 'changed' | 'overlap' | 'partial_over_complete'
      readonly currentImportIds: readonly string[]
    }

const overlaps = (range: DatasetRange, head: DatasetHeadState) =>
  range.start < head.rangeEnd && head.rangeStart < range.end

/**
 * 새 배치로 현재 실적 포인터를 바꾸는 계획을 세운다(2C 7-4). 새 기간과 겹치는 포인터만 대상이며, 그 현재 배치 목록이
 * 사용자가 확인한 목록과 달라야 changed, 겹치는데 대체를 명시하지 않으면 overlap, 부분 자료가 완전한 자료를 대체하려
 * 하면 partial_over_complete다. 대체하면 겹친 포인터를 지우고 새 기간의 포인터를 만들며, 같은 시작일의 이전 generation에
 * 1을 더한다. 이전 배치와 행은 지우지 않으므로, 같은 기간의 금액을 두 번 합산하지 않으면서 정정 이력을 유지한다.
 */
export function planDatasetReplacement(input: DatasetReplacementInput): DatasetReplacementPlan {
  const heads = input.heads.filter((head) => input.ranges.some((range) => overlaps(range, head)))
  const currentImportIds = [...new Set(heads.map(({ currentImportId }) => currentImportId))].sort()
  const expected = [...new Set(input.expectedCurrentImportIds)].sort()
  if (currentImportIds.join(',') !== expected.join(','))
    return { ok: false, reason: 'changed', currentImportIds }
  if (heads.length > 0 && !input.replace) return { ok: false, reason: 'overlap', currentImportIds }
  if (input.completeness === 'partial' && heads.some((head) => head.completeness === 'complete'))
    return { ok: false, reason: 'partial_over_complete', currentImportIds }
  const generations = new Map(heads.map((head) => [head.rangeStart, head.generation]))
  return {
    ok: true,
    replacedImportIds: currentImportIds,
    removeRangeStarts: heads.map(({ rangeStart }) => rangeStart).sort(),
    create: input.ranges.map((range) => ({
      ...range,
      generation: (generations.get(range.start) ?? 0) + 1,
    })),
  }
}
