import type { ChangeSetSummaryDto } from '@/application/platform/dtos/catalog-management'

type ChangeSetStatus = ChangeSetSummaryDto['status']

/** 가격 관리 화면의 변경 세트 상태 문구다. */
export const CHANGE_SET_STATUS_LABELS: Readonly<Record<ChangeSetStatus, string>> = {
  draft: '작성 중',
  in_review: '검토 대기',
  approved: '승인 완료',
  rejected: '반려',
  published: '발행 완료',
}

/** 담당자의 조치가 필요한 상태를 먼저 표시하는 순서다. */
const STATUS_ORDER: Readonly<Record<ChangeSetStatus, number>> = {
  in_review: 0,
  approved: 1,
  draft: 2,
  rejected: 3,
  published: 4,
}

const ISSUE_LABELS: Readonly<Record<string, string>> = {
  TOO_MANY_CHANGES: '변경 수가 한도를 초과한다',
  CHANGE_DUPLICATE: '같은 가격 항목을 두 번 변경한다',
  REMOVE_TARGET_MISSING: '제외할 기존 가격이 없다',
  EVIDENCE_MISSING: '원문 근거가 없다',
  PRICE_INVALID: '가격 값이 올바르지 않다',
  MODEL_UNKNOWN: '등록되지 않은 모델이다',
  PRICE_EXPIRED: '적용 기간이 끝난 가격이다',
  UNIT_CHANGED: '기존 가격과 단위가 다르다',
  CONDITION_DUPLICATE: '같은 조건의 가격이 이미 있다',
  NO_CHANGES: '변경 내용이 없다',
  COMPILE_FAILED: '다음 가격 버전을 만들 수 없다',
  MISSING_VALUE: '필수 값이 없다',
  PRICE_UNIT_UNKNOWN: '가격 단위를 알 수 없다',
  INVALID_DECIMAL: '숫자 형식이 올바르지 않다',
  INVALID_CURRENCY: '통화 코드가 올바르지 않다',
  INVALID_DATE: '날짜 형식이 올바르지 않다',
  EFFECTIVE_PERIOD_INVALID: '적용 기간이 올바르지 않다',
  PRICE_CONDITION_UNSUPPORTED: '지원하지 않는 가격 조건이다',
  VALUE_TOO_LONG: '값이 너무 길다',
  CONTROL_CHARACTER: '제어 문자가 포함되어 있다',
  PRICE_REMOVED: '다음 버전에서 가격 항목을 제외한다',
  FUTURE_EFFECTIVE_DATE: '적용일이 미래다',
  EFFECTIVE_DATE_UNKNOWN: '적용일을 확인하지 못했다',
  ZERO_PRICE: '0원 가격이다',
  ZERO_PRICE_UNVERIFIED: '0원 가격의 무료 여부를 확인해야 한다',
  NEW_PRICE_ITEM: '새 가격 항목이다',
  PAID_FROM_ZERO: '무료 가격이 유료로 바뀐다',
  PRICE_JUMP: '기존 가격 대비 30% 이상 바뀐다',
  IMPACT_INCOMPLETE: '일부 변경은 대표 시나리오 금액에 반영되지 않는다',
  SOURCE_REF_MISSING: '출처 표기가 없다',
}

/** 검증 문제 코드를 화면 문구로 바꾼다. 모르는 코드는 코드를 그대로 표시한다. */
export function issueLabel(code: string): string {
  return ISSUE_LABELS[code] ?? code
}

const DIMENSION_LABELS: Readonly<Record<string, string>> = {
  input_token: '입력 토큰',
  output_token: '출력 토큰',
  cache_read: '캐시 읽기',
  cache_write: '캐시 쓰기',
  request: '요청',
  gpu_hour: 'GPU 시간',
  gpu_month: 'GPU 월',
  seat_month: '좌석 월',
  purchase: '구매',
}

/** 출처의 자료 종류 문구다. */
export const SOURCE_KIND_LABELS: Readonly<Record<string, string>> = {
  price: '가격',
  throughput: '처리량',
  fx: '환율',
  billing_api: '청구 API',
  billing_csv: '청구 CSV',
}

export interface PriceAmountView {
  readonly rate: string
  readonly unitQuantity: string
  readonly currency: string
  readonly dimension: string
}

/** 10진 문자열의 정수 부분에 천 단위 쉼표를 넣는다. 소수 부분과 부호는 그대로 둔다. */
export function groupDigits(value: string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(value)
  if (match === null) return value
  return `${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`
}

/**
 * 가격을 '통화 금액 / 수량 단위'로 표시한다. 0원은 확인한 무료(verifiedFree)와 확인하지 않은 값을 다른 문구로 구분한다.
 */
export function priceLabel(amount: PriceAmountView | null, verifiedFree = false): string {
  if (amount === null) return '-'
  const unit = DIMENSION_LABELS[amount.dimension] ?? amount.dimension
  const zero = /^0+(\.0+)?$/.test(amount.rate)
  const value = zero ? (verifiedFree ? '무료' : '0(무료 여부 미확인)') : groupDigits(amount.rate)
  return `${amount.currency} ${value} / ${groupDigits(amount.unitQuantity)} ${unit}`
}

/** 변경률(0.25)을 백분율(+25%)로 표시한다. 계산할 수 없으면 '-'다. */
export function changeRateLabel(rate: string | null): string {
  if (rate === null) return '-'
  const percent = Math.round(Number(rate) * 1000) / 10
  if (!Number.isFinite(percent)) return '-'
  return `${percent > 0 ? '+' : ''}${percent}%`
}

export interface ChangeSetRow {
  readonly id: string
  readonly status: ChangeSetStatus
  readonly blockingCount: number | null
  readonly updatedAt: string
}

/** 검토 대기·승인 완료·작성 중 순서로, 같은 상태는 최근 갱신 순서로 정렬한다. */
export function sortChangeSets<T extends ChangeSetRow>(rows: readonly T[]): readonly T[] {
  return [...rows].sort(
    (left, right) =>
      STATUS_ORDER[left.status] - STATUS_ORDER[right.status] ||
      right.updatedAt.localeCompare(left.updatedAt) ||
      left.id.localeCompare(right.id),
  )
}

/** 작성 중인 변경 세트에 차단 문제가 있으면 '보류'로 표시한다. */
export function changeSetStateLabel(row: ChangeSetRow): string {
  if (row.status === 'draft' && (row.blockingCount ?? 0) > 0) return '보류'
  return CHANGE_SET_STATUS_LABELS[row.status]
}

/** 검증 결과 요약이다. 검증 전이면 '검증 전'이다. */
export function validationLabel(blockingCount: number | null, warningCount: number | null): string {
  if (blockingCount === null || warningCount === null) return '검증 전'
  return `차단 ${blockingCount}개, 경고 ${warningCount}개`
}

/** 문제 목록에서 경고 확인 식별자('코드:논리 키', 전체 변경은 별표)를 만든다. */
export function warningKey(issue: {
  readonly code: string
  readonly logicalKey: string | null
}): string {
  return `${issue.code}:${issue.logicalKey ?? '*'}`
}

/** ISO 시각을 한국 시간으로 표시한다. */
export function dateTimeLabel(value: string | null): string {
  if (value === null) return '-'
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  }).format(new Date(value))
}
