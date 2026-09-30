import type {
  ComparisonSummaryDto,
  ComparisonTargetDto,
} from '@/application/platform/dtos/comparisons'

type StoredComparisonKind = ComparisonSummaryDto['kind']
type ChangeDimension = ComparisonTargetDto['dimensions'][number]

/** 저장 비교의 종류 이름이다. */
export const COMPARISON_KIND_LABELS: Readonly<Record<StoredComparisonKind, string>> = {
  deployment_options: '배포 대안 비교',
  price_refresh: '가격 갱신',
  assumption_change: '사용량 가정 변경',
  engine_change: '계산 엔진 변경',
  mixed_change: '여러 조건 변경',
}

/** 두 실행 사이에 바뀔 수 있는 조건의 이름이다. 표시 순서는 도메인의 변경 항목 순서와 같다. */
export const CHANGE_DIMENSION_LABELS: Readonly<Record<ChangeDimension, string>> = {
  price: '가격 버전',
  selection: '선택 조합',
  assumption: '사용량 가정',
  cost_scope: '비용 포함 범위',
  engine: '계산 엔진',
}

/** 비교 차단 사유와 비교 결과 안내의 문구다. 승인 예산 비교와 저장 비교가 같은 문구를 사용한다. */
export const COMPARISON_ISSUE_TEXT: Readonly<Record<string, string>> = {
  INCOMPLETE_RESULT: '미산정 비용이나 완료하지 못한 실행이 있어 비교할 수 없다.',
  BASIS_MISSING:
    '이전 계산 엔진의 실행이라 비교 기준이 없다. 현재 엔진으로 다시 계산한 뒤 비교한다.',
  CURRENCY_MISMATCH: '계산 통화가 달라 비교할 수 없다.',
  HORIZON_MISMATCH: '기간 구성이 달라 비교할 수 없다.',
  WORKLOAD_SCOPE_MISMATCH: '업무 범위가 달라 비교할 수 없다.',
  KIND_MISMATCH: '선택한 비교 종류와 실제 변경이 다르다.',
  NON_PRICE_CHANGE: '가격 외 조건도 달라졌다. 따라서 차이를 가격 효과로만 해석할 수 없다.',
  COST_SCOPE_CHANGED:
    '배포 방식이나 비용 포함 범위가 달라졌다. 차이를 가격만의 효과로 해석할 수 없다.',
}

export function comparisonIssueText(code: string): string {
  return COMPARISON_ISSUE_TEXT[code] ?? '비교 조건을 확인할 수 없다.'
}

/**
 * 바뀐 조건에 따라 차이의 의미를 구분한다. 가격 버전만 바뀌면 가격 효과, 계산 엔진만 바뀌면 엔진 효과이고, 그 외에는
 * 여러 요인이 섞인 전체 전망 차이다.
 */
export function comparisonEffectLabel(dimensions: readonly ChangeDimension[]): string {
  if (dimensions.length === 0) return '같은 조건'
  if (dimensions.length === 1 && dimensions[0] === 'price') return '가격 효과'
  if (dimensions.length === 1 && dimensions[0] === 'engine') return '엔진 효과'
  return '전체 전망 차이'
}

/** 바뀐 조건과 같은 조건을 나눈 문구다. */
export function dimensionTexts(dimensions: readonly ChangeDimension[]): {
  readonly changed: string
  readonly same: string
} {
  const all = Object.keys(CHANGE_DIMENSION_LABELS) as ChangeDimension[]
  const names = (items: readonly ChangeDimension[]) =>
    items.length === 0 ? '없음' : items.map((item) => CHANGE_DIMENSION_LABELS[item]).join(', ')
  return {
    changed: names(all.filter((item) => dimensions.includes(item))),
    same: names(all.filter((item) => !dimensions.includes(item))),
  }
}
