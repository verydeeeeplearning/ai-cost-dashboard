import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseQuantityUnit,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { assertEnterpriseText } from './business-service'
import {
  assertOutcomeDefinitionRevision,
  type OutcomeDefinitionRevision,
} from './outcome-definition'

export interface WorkloadRequirementRevision extends EnterpriseScope, EnterpriseRevision {
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly status: 'draft' | 'complete'
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly unit: EnterpriseQuantityUnit
  readonly minimumQualityScore: string | null
  readonly maximumE2eMs: string | null
  readonly maximumAttempts: number
}
export function assertWorkloadRequirementRevision(
  value: WorkloadRequirementRevision,
  definition: OutcomeDefinitionRevision,
): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertEnterpriseUuid(value.serviceId, 'serviceId')
  assertEnterpriseUuid(value.definitionRevisionId, 'definitionRevisionId')
  assertEnterprisePeriod(value.period)
  assertEnterpriseText(value.populationId, 'populationId')
  assertOutcomeDefinitionRevision(definition)
  assertSameEnterpriseScope(definition, value)
  if (
    value.serviceId.toLowerCase() !== definition.serviceId.toLowerCase() ||
    value.definitionRevisionId.toLowerCase() !== definition.id.toLowerCase() ||
    value.populationId !== definition.populationId ||
    value.unit !== definition.unit ||
    value.period.timeZone !== definition.period.timeZone ||
    Date.parse(value.period.start) !== Date.parse(definition.period.start) ||
    Date.parse(value.period.end) !== Date.parse(definition.period.end)
  )
    throw new InvalidInputError(
      'definitionRevisionId',
      '요구 조건은 같은 업무·정의·단위·기간·모집단을 참조해야 합니다.',
    )
  if (
    !['draft', 'complete'].includes(value.status) ||
    !Number.isSafeInteger(value.maximumAttempts) ||
    value.maximumAttempts < 1 ||
    value.maximumAttempts > definition.maxAttempts
  )
    throw new InvalidInputError(
      'maximumAttempts',
      '요구 조건의 시도 상한은 결과 정의의 범위 안이어야 합니다.',
    )
  if (value.minimumQualityScore !== null) {
    const score = parseEnterpriseDecimal(value.minimumQualityScore)
    if (score.isNegative() || score.compare(parseEnterpriseDecimal('1')) > 0)
      throw new InvalidInputError('minimumQualityScore', '품질 점수의 범위는 0~1입니다.')
  }
  if (value.maximumE2eMs !== null && !parseEnterpriseDecimal(value.maximumE2eMs).isPositive())
    throw new InvalidInputError('maximumE2eMs', '지연 한도는 양수여야 합니다.')
  if (
    value.status === 'complete' &&
    (definition.status !== 'complete' ||
      (definition.outcomeKind === 'joint_quality_slo' &&
        (value.minimumQualityScore === null || value.maximumE2eMs === null)))
  )
    throw new InvalidInputError(
      'status',
      '완성된 요구 조건에는 완성된 정의와 해당 품질·지연 한도가 필요합니다.',
    )
}
