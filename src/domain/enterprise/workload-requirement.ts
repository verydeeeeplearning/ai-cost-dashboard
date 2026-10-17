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

export interface WorkloadSupplyChainRequirement {
  readonly format: 'workload-supply-chain-requirement'
  readonly version: 1
  readonly languages: readonly string[]
  readonly capabilities: readonly string[]
  readonly minimumContextTokens: number | null
  readonly minimumQualityPassRate?: string
  readonly minimumSloPassRate?: string
  readonly policy: {
    readonly processingRegions: readonly string[]
    readonly storageRegions: readonly string[]
    readonly maximumRetentionDays: number | null
    readonly allowsTraining: boolean | null
    readonly requiresTenantIsolation: boolean
    readonly allowedLicenses: readonly string[]
  }
}

export function assertWorkloadSupplyChainRequirement(value: WorkloadSupplyChainRequirement): void {
  if (value.format !== 'workload-supply-chain-requirement' || value.version !== 1)
    throw new InvalidInputError(
      'supplyChain.version',
      '지원하는 공급 요구 형식과 버전이 필요합니다.',
    )
  const list = (values: readonly string[], field: string, limit: number, length: number) => {
    if (!Array.isArray(values) || values.length > limit)
      throw new InvalidInputError(field, '요구 목록의 허용 개수를 초과했습니다.')
    const keys = new Set<string>()
    for (const item of values) {
      if (
        typeof item !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(item) ||
        item.length > length ||
        keys.has(item.toLowerCase())
      )
        throw new InvalidInputError(field, '중복 없는 한정된 요구 식별자가 필요합니다.')
      keys.add(item.toLowerCase())
    }
  }
  list(value.languages, 'supplyChain.languages', 16, 40)
  list(value.capabilities, 'supplyChain.capabilities', 32, 80)
  list(value.policy.processingRegions, 'supplyChain.policy.processingRegions', 16, 80)
  list(value.policy.storageRegions, 'supplyChain.policy.storageRegions', 16, 80)
  list(value.policy.allowedLicenses, 'supplyChain.policy.allowedLicenses', 16, 80)
  for (const field of ['minimumQualityPassRate', 'minimumSloPassRate'] as const) {
    if (value[field] === undefined) continue
    const rate = parseEnterpriseDecimal(value[field])
    if (rate.isNegative() || rate.compare(parseEnterpriseDecimal('1')) > 0)
      throw new InvalidInputError(field, '명시 합격률 기준은 0~1입니다. 개별 점수 한도와 다릅니다.')
  }
  if (
    value.minimumContextTokens !== null &&
    (!Number.isSafeInteger(value.minimumContextTokens) || value.minimumContextTokens <= 0)
  )
    throw new InvalidInputError(
      'minimumContextTokens',
      '문맥 최소량은 양의 정수 또는 미선언입니다.',
    )
  if (
    value.policy.maximumRetentionDays !== null &&
    (!Number.isSafeInteger(value.policy.maximumRetentionDays) ||
      value.policy.maximumRetentionDays < 0)
  )
    throw new InvalidInputError(
      'maximumRetentionDays',
      '보존 한도는 0 이상의 정수 또는 미선언입니다.',
    )
  if (
    (value.policy.allowsTraining !== null && typeof value.policy.allowsTraining !== 'boolean') ||
    typeof value.policy.requiresTenantIsolation !== 'boolean'
  )
    throw new InvalidInputError('policy', '학습 사용과 tenant 격리 조건을 명시해야 합니다.')
}

export type WorkloadEligibilityCondition = 'quality' | 'slo' | 'capability' | 'policy'
export interface WorkloadEligibilityCheck {
  readonly condition: WorkloadEligibilityCondition
  readonly state: 'pass' | 'fail' | 'unknown'
  readonly basis: 'documented' | 'observed' | 'synthetic' | 'unknown'
  readonly reason: string
}
/** 서버가 각각 판정한 조건을 묶습니다. 비용과 공개 지수는 적격성을 덮어쓰지 않습니다. */
export function assessWorkloadCandidate(checks: readonly WorkloadEligibilityCheck[]) {
  const conditions: readonly WorkloadEligibilityCondition[] = [
    'quality',
    'slo',
    'capability',
    'policy',
  ]
  for (const check of checks) {
    if (
      !conditions.includes(check.condition) ||
      !['pass', 'fail', 'unknown'].includes(check.state) ||
      !['documented', 'observed', 'synthetic', 'unknown'].includes(check.basis)
    )
      throw new InvalidInputError('checks', '조건 판정과 근거 성격을 따로 명시해야 합니다.')
    assertEnterpriseText(check.reason, 'checks.reason', 2000)
  }
  const missingConditions = conditions.filter(
    (condition) => !checks.some((check) => check.condition === condition),
  )
  const status = checks.some((check) => check.state === 'fail')
    ? ('excluded' as const)
    : missingConditions.length ||
        checks.some((check) => check.state === 'unknown' || check.basis === 'unknown')
      ? ('pending_validation' as const)
      : ('eligible' as const)
  return {
    status,
    executionEligible: status === 'eligible',
    checks: checks.map((check) => ({ ...check })),
    missingConditions,
  }
}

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
  readonly supplyChain?: WorkloadSupplyChainRequirement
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
  if (value.supplyChain !== undefined) assertWorkloadSupplyChainRequirement(value.supplyChain)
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
