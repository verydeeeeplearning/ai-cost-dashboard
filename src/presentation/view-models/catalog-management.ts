import type {
  ChangeSetSummaryDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'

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
  MODEL_UNRESOLVED: '정확한 모델 대응을 검토해야 한다',
  MODEL_AMBIGUOUS: '같은 제공 경로가 여러 모델을 가리킨다',
  MODEL_PERFORMANCE_MISSING: '출처에 해당 모델의 성능 지표가 없다',
  MODEL_METADATA_INVALID: '모델 사양의 원문을 확인해야 한다',
  MODEL_NAME_MISSING: '원문 모델 이름을 확인해야 한다',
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
  SOURCE_UNIT_CHANGED: '원문의 가격 단위가 바뀌었다',
  SOURCE_CURRENCY_UNEXPECTED: '원문의 통화가 등록한 통화와 다르다',
  SOURCE_TERM_UNKNOWN: '약정 기간을 확인하지 못했다',
  SOURCE_CONDITION_UNKNOWN: '가격 조건(문맥 길이 등)을 확인하지 못했다',
  SOURCE_DUPLICATE_ROW: '원문에 같은 가격 항목이 다른 값으로 두 번 있다',
  SOURCE_FOOTNOTE: '원문 각주의 조건을 확인해야 한다',
  SOURCE_MODEL_NAME_ABBREVIATED: '원문 모델 이름이 약어다. 모델 대응을 확인해야 한다',
  SOURCE_NOT_ORDERABLE: '주문 가능한 리전이 없는 제품이다. 비교에 사용할지 확인해야 한다',
  SOURCE_PRICE_STRUCK_THROUGH: '원문이 취소선으로 표시한 가격이다. 현재 적용 여부를 확인해야 한다',
  SOURCE_DISCOUNT_ACTIVE: '원문에 기간 할인이 표시되어 있다. 할인 전후 가격을 확인해야 한다',
  PRICE_MARKET_UNSUPPORTED: '지원하지 않는 판매 경로다',
  NEW_THROUGHPUT_ITEM: '새 성능 곡선이다',
  THROUGHPUT_CHANGED: '같은 조건의 성능 곡선 값이 바뀐다',
  THROUGHPUT_REMOVED: '다음 버전에서 성능 곡선을 제외한다',
  THROUGHPUT_KEY_MISMATCH: '성능 곡선 ID가 측정 조건과 다르다',
  THROUGHPUT_CURVE_INVALID: '성능 곡선이 곡선 규칙(응답 속도 오름차순, 처리량 비증가)을 위반한다',
  BENCHMARK_SINGLE_POINT: '측정점이 1개인 곡선이다',
  HARDWARE_VARIANT_MIXED:
    '원본 하드웨어 이름이 다른 측정 행을 합친 곡선이다. 물리 구성이 같은지 확인한다',
}

/** 성능 곡선 항목의 논리 키 접두어다. 도메인 규칙(throughput-revision)과 같은 값이다. */
const THROUGHPUT_KEY_PREFIX = 'benchmark:'

/** 변경이 성능 곡선 항목의 변경인지 판단한다. 제외 변경은 논리 키로 구분한다. */
export function isThroughputChange(change: {
  readonly action: string
  readonly logicalKey: string
}): boolean {
  return (
    change.action === 'upsert_throughput' || change.logicalKey.startsWith(THROUGHPUT_KEY_PREFIX)
  )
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

/** 출처 커넥터의 화면 이름이다. 모르는 커넥터는 등록 이름을 그대로 표시한다. */
const SOURCE_CONNECTOR_LABELS: Readonly<Record<string, string>> = {
  'models-dev-api': 'models.dev 모델 목록',
  'epoch-model-performance': 'Epoch 모델 성능',
  'artificial-analysis-free': 'Artificial Analysis 무료 내부 자료',
  manual_upload: '파일 입력',
  'openrouter-models': 'OpenRouter 모델 가격',
  'azure-retail-prices': 'Azure 소매 가격',
  'aws-price-list': 'AWS 가격 목록',
  'anthropic-pricing-page': 'Anthropic 가격 문서',
  'openai-pricing-page': 'OpenAI 가격 문서',
  'deepinfra-models': 'DeepInfra 모델 가격',
  'novita-models': 'Novita 모델 가격',
  'cerebras-models': 'Cerebras 모델 가격',
  'sambanova-models': 'SambaNova 모델 가격',
  'gemini-pricing-page': 'Google Gemini 가격 문서',
  'xai-models-page': 'xAI 모델 문서',
  'cloudflare-workers-ai-pricing': 'Cloudflare Workers AI 가격 문서',
  'aws-bedrock-price-list': 'AWS Bedrock 가격 목록',
  'azure-foundry-prices': 'Azure AI Foundry 가격',
  'oci-price-list': 'OCI Generative AI 가격 목록',
  'oci-gpu-price-list': 'OCI GPU 가격 목록',
  'aws-ec2-on-demand-prices': 'AWS EC2 온디맨드 가격',
  'verda-instance-types': 'Verda 인스턴스 가격',
  'vultr-plans-metal': 'Vultr 베어메탈 가격',
  'coreweave-pricing-page': 'CoreWeave 가격 페이지',
  'nebius-pricing-page': 'Nebius 가격 페이지',
  'crusoe-pricing-page': 'Crusoe 가격 페이지',
  'digitalocean-gpu-pricing-page': 'DigitalOcean GPU 가격 페이지',
  'hyperstack-pricing-page': 'Hyperstack 가격 페이지',
  'hot-aisle-pricing-page': 'Hot Aisle 가격 페이지',
  'runpod-pricing-page': 'RunPod 가격 페이지',
  'google-cloud-gpu-pricing-page': 'Google Cloud GPU 가격 페이지',
}

export function sourceLabel(connectorType: string): string {
  return SOURCE_CONNECTOR_LABELS[connectorType] ?? connectorType
}

/** 수집 실행의 실패·중단 사유와 담당자의 조치다. */
const RUN_ERROR_LABELS: Readonly<Record<string, string>> = {
  SOURCE_LIST_INCOMPLETE: '전체 모델 목록의 확인을 완료하지 못했다. 남은 페이지를 확인한다',
  SOURCE_SENSITIVE_RESPONSE: '인증 정보가 포함된 응답을 보관하지 않았다. 출처 연결을 확인한다',
  TIME_BUDGET_EXCEEDED: '실행 시간 한도에 도달했다',
  SOURCE_TIMEOUT: '출처 응답 시간이 초과됐다',
  SOURCE_RATE_LIMITED: '출처의 요청 한도를 초과했다',
  SOURCE_NETWORK_ERROR: '출처에 연결하지 못했다',
  SOURCE_HTTP_ERROR: '출처가 오류 응답을 반환했다',
  SOURCE_STRUCTURE_CHANGED: '출처 구조가 바뀌었다. 해석기를 확인해야 한다',
  SOURCE_EMPTY_RESPONSE: '출처가 빈 응답을 반환했다. 해석기를 확인해야 한다',
  SOURCE_INVALID_JSON: '출처 응답을 해석하지 못했다. 해석기를 확인해야 한다',
  SOURCE_PAGE_LOOP: '다음 페이지 주소가 반복됐다. 해석기를 확인해야 한다',
  SOURCE_CURSOR_INVALID: '저장한 페이지 위치를 사용할 수 없다',
  SOURCE_RESPONSE_TOO_LARGE: '출처 응답이 크기 한도를 초과했다',
  SOURCE_REDIRECT_BLOCKED: '출처가 등록하지 않은 주소로 이동을 요청했다',
  SOURCE_URL_NOT_ALLOWED: '등록하지 않은 출처 주소다',
  SOURCE_ACCESS_DENIED: '출처 접근 권한이 없다. 연결 설정을 확인해야 한다',
  SOURCE_NOT_CONFIGURED: '출처 연결 설정이 없다',
  SOURCE_UNEXPECTED_ERROR: '예상하지 못한 오류로 중단했다',
  PARSER_CHANGED: '해석기 버전이 바뀌어 새 실행이 필요하다',
}

export function runErrorLabel(code: string): string {
  return RUN_ERROR_LABELS[code] ?? code
}

type LastRun = NonNullable<IngestionSourceDto['lastRun']>

/** 마지막 실행의 결과다. 수집 성공과 후보 보류, 일부 저장과 중단 사유를 구분한다. */
export function runResultLabel(
  run: Pick<LastRun, 'status' | 'pageCount' | 'heldCount' | 'lastErrorCode'>,
): string {
  const reason = run.lastErrorCode === null ? null : runErrorLabel(run.lastErrorCode)
  switch (run.status) {
    case 'completed':
      return run.heldCount > 0
        ? `수집 완료, 보류 후보 ${run.heldCount}개`
        : '수집 완료, 보류 후보 없음'
    case 'partial':
      return `${run.pageCount}페이지까지 저장, ${reason ?? '중단'}`
    case 'failed':
      return reason ?? '실패'
    case 'running':
      return `${run.pageCount}페이지까지 저장, 수집 중`
    case 'pending':
      return '수집 대기'
  }
}

/** 출처의 자료 종류 문구다. */
export const SOURCE_KIND_LABELS: Readonly<Record<string, string>> = {
  model: '모델 목록',
  model_performance: '모델 성능',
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
