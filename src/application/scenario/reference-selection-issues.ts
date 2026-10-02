import {
  FX_SELECTION_PROVIDERS,
  DECISION_SCENARIO_SCHEMA_VERSION,
  REFERENCE_CONTRACT_POLICIES,
  REFERENCE_SCENARIO_SCHEMA_VERSION,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import { Decimal } from '@/domain/value-objects/decimal'
import { decimalIssues, issue, oneOf } from './field-issues'

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** YYYY-MM-DD 형식이고 달력에 있는 날짜인지 확인한다. 예를 들어 2026-02-30은 거부한다. */
function isCalendarDate(text: string): boolean {
  const match = DATE.exec(text)
  if (match === null) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

/**
 * 환율 선택을 검사한다(2C 6-2). 개정 ID와 값은 함께 입력하고, 사용자 입력 환율과 동시에 지정할 수 없으며, 표시 통화를
 * 환산하는 시나리오에만 선택한다. 개정의 존재, 범위, 값의 일치는 서버의 참조 해석이 확인한다.
 */
function fxSelectionIssues(input: ScenarioInput): FieldIssue[] {
  const { exchangeRateRevisionId, exchangeRate } = input.references!
  if (exchangeRateRevisionId === null && exchangeRate === undefined) return []
  if (exchangeRate === undefined)
    return [
      issue('references.exchangeRate', 'FX_SELECTION_INCOMPLETE', '선택한 환율 개정의 값이 없다'),
    ]
  if (exchangeRateRevisionId === null)
    return [
      issue(
        'references.exchangeRateRevisionId',
        'FX_SELECTION_INCOMPLETE',
        '환율 값에 해당하는 개정 ID가 없다',
      ),
    ]
  if (input.exchangeRate !== undefined)
    return [
      issue(
        'exchangeRate',
        'FX_SELECTION_CONFLICT',
        '환율 개정을 선택하면 사용자 입력 환율을 함께 지정할 수 없다',
      ),
    ]
  if (input.displayCurrency === undefined)
    return [
      issue(
        'references.exchangeRate',
        'NOT_APPLICABLE',
        '환산하지 않는 시나리오에는 환율을 선택하지 않는다',
      ),
    ]
  const issues = decimalIssues(exchangeRate.rate, 'references.exchangeRate.rate', {
    positive: true,
  })
  if (!isCalendarDate(exchangeRate.asOf))
    issues.push(issue('references.exchangeRate.asOf', 'INVALID_DATE', 'YYYY-MM-DD 날짜가 아니다'))
  if (!oneOf(exchangeRate.provider, FX_SELECTION_PROVIDERS))
    issues.push(
      issue('references.exchangeRate.provider', 'INVALID_VALUE', '정의되지 않은 제공자다'),
    )
  return issues
}

/**
 * 형식 5의 참조 선택을 검사한다(2C 단계 3). 실제 계산 스냅숏 ID(releaseId)는 공개 전용이면 공개 버전, 계약 선택이면
 * 계약 버전이어야 한다. 공개 전용 정책은 계약 버전을 가질 수 없고, 계약 정책은 계약 버전이 필요하다. 성능 선택은 대안·업무
 * 조합마다 1개이고, 가동률은 0보다 크고 1 이하다. 또한 성능 선택은 하드웨어 대안의 곡선이 있는 업무를 가리켜야 하고,
 * 대안 1개의 선택은 같은 가동률을 사용한다(2C 5-4). 발행 여부와 계약의 기반 버전은 서버의 참조 해석이 확인하고, 선택한
 * 개정과 대안 곡선의 일치는 벤치마크 자료를 조회한 뒤 확인한다(loadHardwareReferences).
 */
export function referenceSelectionIssues(input: ScenarioInput): FieldIssue[] {
  const references = input.references
  if (
    input.schemaVersion !== REFERENCE_SCENARIO_SCHEMA_VERSION &&
    input.schemaVersion !== DECISION_SCENARIO_SCHEMA_VERSION
  )
    return references === undefined
      ? []
      : [issue('references', 'UNSUPPORTED_VERSION', '참조 선택은 형식 5·6에서 입력할 수 있다')]
  if (references === undefined)
    return input.schemaVersion === DECISION_SCENARIO_SCHEMA_VERSION
      ? []
      : [issue('references', 'REQUIRED', '형식 5에는 참조 선택이 필요하다')]

  const issues: FieldIssue[] = []
  if (!oneOf(references.contractPolicy, REFERENCE_CONTRACT_POLICIES))
    issues.push(issue('references.contractPolicy', 'INVALID_VALUE', '정의되지 않은 정책이다'))
  else if (references.contractPolicy === 'public_only' && references.contractReleaseId !== null)
    issues.push(
      issue(
        'references.contractReleaseId',
        'CONTRACT_NOT_ALLOWED',
        '공개 가격만 사용하는 정책에는 계약 버전을 선택할 수 없다',
      ),
    )
  else if (references.contractPolicy !== 'public_only' && references.contractReleaseId === null)
    issues.push(
      issue(
        'references.contractReleaseId',
        'CONTRACT_REQUIRED',
        '계약 정책에는 계약 버전이 필요하다',
      ),
    )
  else if (input.releaseId !== (references.contractReleaseId ?? references.publicReleaseId))
    issues.push(
      issue(
        'releaseId',
        'REFERENCE_RELEASE_MISMATCH',
        '계산 기준정보는 계약 버전 또는 공개 전용의 공개 버전이어야 한다',
      ),
    )
  if (!isCalendarDate(references.valuationDate))
    issues.push(issue('references.valuationDate', 'INVALID_DATE', 'YYYY-MM-DD 날짜가 아니다'))
  issues.push(...fxSelectionIssues(input))

  const seen = new Set<string>()
  const utilizations = new Map<string, string>()
  for (const selection of references.throughputSelections) {
    const path = `references.throughputSelections.${selection.optionId}.${selection.workloadId}`
    const key = `${selection.optionId}\u0000${selection.workloadId}`
    if (seen.has(key))
      issues.push(issue(path, 'DUPLICATE_SELECTION', '대안·업무마다 성능 선택은 1개다'))
    seen.add(key)
    issues.push(
      ...decimalIssues(selection.utilization, `${path}.utilization`, {
        positive: true,
        max: Decimal.ONE,
      }),
    )
    const option = input.hardwareOptions?.find(({ optionId }) => optionId === selection.optionId)
    if (option === undefined) {
      issues.push(issue(path, 'UNKNOWN_OPTION', '시나리오에 없는 하드웨어 대안이다'))
      continue
    }
    if (!Object.hasOwn(option.workloads, selection.workloadId))
      issues.push(
        issue(path, 'UNKNOWN_WORKLOAD_CURVE', '하드웨어 대안에 곡선을 선택하지 않은 업무다'),
      )
    const utilization = utilizations.get(selection.optionId)
    if (utilization === undefined) utilizations.set(selection.optionId, selection.utilization)
    else if (utilization !== selection.utilization)
      issues.push(
        issue(
          `${path}.utilization`,
          'UTILIZATION_CONFLICT',
          '하드웨어 대안 1개의 성능 선택은 같은 가동률을 사용한다',
        ),
      )
  }
  return issues
}
