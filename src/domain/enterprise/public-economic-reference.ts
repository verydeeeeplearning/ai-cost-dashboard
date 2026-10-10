import { InvalidInputError } from '@/domain/errors/domain-error'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { isCurrencyCode } from '@/domain/value-objects/money'
import { assertEnterpriseText } from './business-service'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterprisePeriod,
} from './context'
import {
  ENTERPRISE_SOURCE_USES,
  decideEnterpriseSourceUse,
  type EnterpriseSourceRightsRevision,
  type EnterpriseSourceUse,
} from './source-rights'

export const PUBLIC_ECONOMIC_KINDS = [
  'gpu_price',
  'api_price',
  'gpu_hardware',
  'benchmark',
  'korean_electricity',
  'labor_statistics',
  'exchange_rate',
  'macro_series',
] as const
export type PublicEconomicKind = (typeof PUBLIC_ECONOMIC_KINDS)[number]
export interface PublicEconomicReferenceMetadata {
  readonly kind: PublicEconomicKind
  readonly revisionId: string
  readonly itemId: string
  /** 기존 공개 evidence 저장소의 고정 출처 개정입니다. 연결하지 않은 번들은 null입니다. */
  readonly sourceRevisionId: string | null
  readonly sourceKind:
    'official_price' | 'public_benchmark' | 'public_statistics' | 'editorial_assessment'
  readonly publisher: string | null
  readonly sourceLocation: string
  /** 원래 날짜 정밀도를 유지합니다. 조회일을 효력일이나 자정 시각으로 복사하지 않습니다. */
  readonly timestamps: {
    readonly retrievedAt: string | null
    readonly publishedAt: string | null
    readonly observedAt: string | null
  }
  readonly effectivePeriod: EnterprisePeriod | null
  readonly sourcePeriod: EnterprisePeriod | null
  readonly normalizedHash: string
  readonly rawBytesHash: string | null
  readonly parserVersion: string
  readonly unit: string | null
  readonly currency: string | null
  readonly syntheticDependency: false
  readonly conditions: Readonly<Record<string, string | null>>
  readonly coverage: 'complete' | 'partial' | 'unknown'
  readonly missingScope: readonly string[]
}
export const PUBLIC_ECONOMIC_PURPOSES = [
  'cost_estimate',
  'throughput_reference',
  'exchange_reference',
  'labor_estimate',
  'macro_scenario',
  'customer_quality',
  'provider_availability',
  'actual_salary',
  'executed_contract',
  'cash_savings',
  'company_demand',
] as const
export type PublicEconomicPurpose = (typeof PUBLIC_ECONOMIC_PURPOSES)[number]
export interface PublicEconomicReferenceUse {
  readonly purpose: PublicEconomicPurpose
  readonly period: EnterprisePeriod
  readonly expectedUnit: string
  readonly expectedCurrency: string | null
  readonly conditions: Readonly<Record<string, string>>
  readonly temporalPolicy: 'effective_period' | 'snapshot_reference'
  readonly use: EnterpriseSourceUse
}
export interface PublicEconomicCurrentAccess {
  readonly at: string
  readonly state: 'available' | 'unconfirmed' | 'withdrawn' | 'access_restricted' | 'superseded'
  readonly rights: EnterpriseSourceRightsRevision | null
}
const purposes: Record<PublicEconomicKind, readonly PublicEconomicPurpose[]> = {
  gpu_price: ['cost_estimate'],
  api_price: ['cost_estimate'],
  gpu_hardware: ['cost_estimate', 'throughput_reference'],
  benchmark: ['throughput_reference'],
  korean_electricity: ['cost_estimate'],
  labor_statistics: ['labor_estimate'],
  exchange_rate: ['exchange_reference'],
  macro_series: ['macro_scenario'],
}
const conditions: Record<PublicEconomicKind, readonly string[]> = {
  gpu_price: ['hardwareId', 'provider', 'region', 'pricingCondition', 'gpusPerUnit'],
  api_price: ['provider', 'model', 'channel', 'billingMode'],
  gpu_hardware: ['hardwareId', 'memoryGb', 'precision'],
  benchmark: ['model', 'hardwareId', 'inputTokens', 'outputTokens', 'precision'],
  korean_electricity: ['country', 'contractType', 'voltage', 'tariffOption', 'season', 'timeBand'],
  labor_statistics: ['occupation', 'industry', 'region', 'payComponents', 'timeBasis'],
  exchange_rate: ['baseCurrency', 'quoteCurrency'],
  macro_series: ['seriesId', 'frequency', 'adjustment', 'priceBasis'],
}
function invalid(field: string): never {
  throw new InvalidInputError(field, '공개 참조의 고정 식별·단위·기간·적용 조건을 확인해야 합니다.')
}
function exactFields(value: object, keys: readonly string[], field: string) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    invalid(field)
}
export function publicReferenceDatePrecision(value: string): 'day' | 'instant' {
  if (isCatalogDate(value)) return 'day'
  assertEnterpriseTimestamp(value, 'sourceDate')
  return 'instant'
}
function conditionFields(value: Readonly<Record<string, string | null>>) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 64)
    invalid('conditions')
  for (const [key, text] of Object.entries(value)) {
    assertEnterpriseText(key, 'conditionKey', 80)
    if (['__proto__', 'constructor', 'prototype'].includes(key)) invalid('conditionKey')
    if (text !== null) assertEnterpriseText(text, 'conditionValue', 1000)
  }
}
export function assertPublicEconomicReferenceMetadata(
  value: PublicEconomicReferenceMetadata,
): void {
  exactFields(
    value,
    [
      'kind',
      'revisionId',
      'itemId',
      'sourceRevisionId',
      'sourceKind',
      'publisher',
      'sourceLocation',
      'timestamps',
      'effectivePeriod',
      'sourcePeriod',
      'normalizedHash',
      'rawBytesHash',
      'parserVersion',
      'unit',
      'currency',
      'syntheticDependency',
      'conditions',
      'coverage',
      'missingScope',
    ],
    'metadata',
  )
  exactFields(value.timestamps, ['retrievedAt', 'publishedAt', 'observedAt'], 'timestamps')
  if (
    !PUBLIC_ECONOMIC_KINDS.includes(value.kind) ||
    value.syntheticDependency !== false ||
    !['official_price', 'public_benchmark', 'public_statistics', 'editorial_assessment'].includes(
      value.sourceKind,
    )
  )
    invalid('kind')
  for (const key of ['revisionId', 'itemId', 'parserVersion', 'sourceLocation'] as const)
    assertEnterpriseText(value[key], key, 4000)
  if (
    value.revisionId !== value.revisionId.trim() ||
    /^(latest|current|head)$/i.test(value.revisionId)
  )
    invalid('revisionId')
  if (value.sourceRevisionId !== null)
    assertEnterpriseUuid(value.sourceRevisionId, 'sourceRevisionId')
  if (value.publisher !== null) assertEnterpriseText(value.publisher, 'publisher', 200)
  for (const date of Object.values(value.timestamps))
    if (date !== null) publicReferenceDatePrecision(date)
  for (const hash of [value.normalizedHash, value.rawBytesHash])
    if (hash !== null && !/^[a-f0-9]{64}$/.test(hash)) invalid('hash')
  if (value.normalizedHash === null) invalid('normalizedHash')
  for (const period of [value.effectivePeriod, value.sourcePeriod])
    if (period !== null) {
      exactFields(period, ['start', 'end', 'timeZone'], 'period')
      assertEnterprisePeriod(period)
    }
  if (value.unit !== null) assertEnterpriseText(value.unit, 'unit', 100)
  if (value.currency !== null && !isCurrencyCode(value.currency)) invalid('currency')
  conditionFields(value.conditions)
  if (
    !['complete', 'partial', 'unknown'].includes(value.coverage) ||
    value.missingScope.length > 64 ||
    (value.coverage !== 'complete' && value.missingScope.length === 0)
  )
    invalid('coverage')
  value.missingScope.forEach((text) => assertEnterpriseText(text, 'missingScope', 4000))
}

/** 자료의 존재와 추정 적용 가능성을 구분합니다. 숫자 계산·권리 승인·발행은 수행하지 않습니다. */
export function assessPublicEconomicReference(
  reference: PublicEconomicReferenceMetadata | null,
  request: PublicEconomicReferenceUse,
  current: PublicEconomicCurrentAccess,
) {
  assertEnterprisePeriod(request.period)
  assertEnterpriseTimestamp(current.at, 'at')
  assertEnterpriseText(request.expectedUnit, 'expectedUnit', 100)
  if (
    (request.expectedCurrency !== null && !isCurrencyCode(request.expectedCurrency)) ||
    !['effective_period', 'snapshot_reference'].includes(request.temporalPolicy) ||
    !ENTERPRISE_SOURCE_USES.includes(request.use) ||
    !['available', 'unconfirmed', 'withdrawn', 'access_restricted', 'superseded'].includes(
      current.state,
    )
  )
    invalid('request')
  conditionFields(request.conditions)
  const reasons: string[] = [],
    warnings: string[] = [],
    missingConditions: string[] = []
  const common = {
    automaticPublicationAllowed: false as const,
    customerFactsConfirmed: false as const,
  }
  if (!reference)
    return {
      ...common,
      status: 'unavailable' as const,
      canEstimate: false,
      reasons: ['REFERENCE_NOT_FOUND'],
      warnings,
      missingConditions,
      coverage: 'unknown' as const,
      missingScope: ['고정 자료가 없습니다.'],
    }
  assertPublicEconomicReferenceMetadata(reference)
  if (!purposes[reference.kind].includes(request.purpose)) reasons.push('PURPOSE_NOT_SUPPORTED')
  if (current.state === 'superseded') warnings.push('SOURCE_SUPERSEDED')
  else if (current.state !== 'available') reasons.push('SOURCE_' + current.state.toUpperCase())
  if (!current.rights) reasons.push('RIGHTS_UNCONFIRMED')
  else if (
    reference.sourceRevisionId === null ||
    current.rights.sourceRevisionId !== reference.sourceRevisionId ||
    current.rights.sourceKind !== reference.sourceKind
  )
    reasons.push('RIGHTS_BINDING_MISMATCH')
  else
    for (const use of new Set<EnterpriseSourceUse>(['read', 'process', request.use])) {
      const decision = decideEnterpriseSourceUse(current.rights, use, current.at)
      if (!decision.allowed)
        reasons.push(`RIGHTS_${use.toUpperCase()}_${decision.reason.toUpperCase()}`)
    }
  if (reference.publisher === null) reasons.push('PUBLISHER_UNCONFIRMED')
  if (reference.unit === null) reasons.push('UNIT_UNCONFIRMED')
  else if (reference.unit !== request.expectedUnit) reasons.push('UNIT_MISMATCH')
  if (reference.currency !== request.expectedCurrency) reasons.push('CURRENCY_MISMATCH')
  for (const key of new Set([...conditions[reference.kind], ...Object.keys(request.conditions)])) {
    const value = Object.hasOwn(reference.conditions, key) ? reference.conditions[key] : null
    if (value === null || value === undefined || /^(unknown|unspecified|n\/a)$/i.test(value))
      missingConditions.push(key)
    else if (Object.hasOwn(request.conditions, key) && value !== request.conditions[key])
      reasons.push('CONDITION_MISMATCH')
  }
  if (missingConditions.length) reasons.push('CONDITIONS_UNCONFIRMED')
  if (reference.kind === 'korean_electricity' && reference.conditions.country !== 'KR')
    reasons.push('KOREAN_TARIFF_REQUIRED')
  if (reference.effectivePeriod !== null) {
    if (reference.effectivePeriod.timeZone !== request.period.timeZone)
      reasons.push('TIME_ZONE_MISMATCH')
    if (
      Date.parse(reference.effectivePeriod.start) > Date.parse(request.period.start) ||
      Date.parse(reference.effectivePeriod.end) < Date.parse(request.period.end)
    )
      reasons.push('OUTSIDE_EFFECTIVE_PERIOD')
  } else if (
    request.temporalPolicy === 'effective_period' ||
    reference.kind === 'korean_electricity'
  )
    reasons.push('EFFECTIVE_PERIOD_UNCONFIRMED')
  else {
    if (Object.values(reference.timestamps).every((value) => value === null))
      reasons.push('REFERENCE_DATE_UNCONFIRMED')
    warnings.push('SNAPSHOT_ASSUMPTION_REQUIRED')
  }
  if (
    ['labor_statistics', 'macro_series'].includes(reference.kind) &&
    reference.sourcePeriod === null
  )
    reasons.push('SOURCE_PERIOD_UNCONFIRMED')
  if (reference.coverage !== 'complete') warnings.push('PARTIAL_REFERENCE_SCOPE')
  if (reference.rawBytesHash === null) warnings.push('RAW_CAPTURE_UNAVAILABLE')
  const blocked = current.state === 'withdrawn' || current.state === 'access_restricted'
  return {
    ...common,
    status: blocked
      ? ('unavailable' as const)
      : reasons.length
        ? ('reference_only' as const)
        : ('usable_estimate' as const),
    canEstimate: reasons.length === 0,
    reasons: [...new Set(reasons)],
    warnings,
    missingConditions,
    coverage: reference.coverage,
    missingScope: [...reference.missingScope],
  }
}
