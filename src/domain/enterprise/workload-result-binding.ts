import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseText } from './business-service'
import { assertEvidenceContext, type EnterpriseEvidenceContext } from './evidence-source'
import type { WorkloadEligibilityCheck } from './workload-requirement'
import type { EnterpriseProvenance } from './revision'

export interface WorkloadResultTarget {
  readonly configurationKey: string
  readonly configurationHash: string
  readonly packRevisionId: string
  readonly packHash: string
  readonly cohortId: string
  readonly split: string | null
  readonly holdout: boolean | null
}
export interface WorkloadResultMetadata extends WorkloadResultTarget {
  readonly format: 'registered-workload-result-metadata'
  readonly version: 1
  readonly sourceHash: string
  readonly sampleMethod: 'full_population' | 'sampled' | 'synthetic_sample' | 'unknown'
  readonly sampleCount: string | null
  readonly missingCount: string | null
  readonly languages: readonly string[]
  readonly capabilities: readonly string[]
  /** 평가에 사용한 문맥이며 모델의 최대 문맥을 뜻하지 않습니다. */
  readonly contextTokens: number | null
  readonly maximumE2eMs: string | null
  readonly qualityScoreThreshold: string | null
  readonly basis: 'documented' | 'observed' | 'synthetic'
}
export type WorkloadResultRef =
  | {
      readonly kind: 'dataset' | 'evidence'
      readonly revisionId: string
      readonly payloadHash: string
    }
  | {
      readonly kind: 'fact'
      readonly revisionId: string
      readonly payloadHash: string
      readonly sourceId: string
      readonly sourceRecordKey: string
      readonly sourceRevision: string
    }
export type WorkloadResultApplicability = 'direct' | 'related' | 'incompatible' | 'unknown'
export interface WorkloadResultBinding extends EnterpriseScope {
  readonly format: 'workload-result-binding'
  readonly version: 1
  readonly definitionRevisionId: string
  readonly definitionHash: string
  readonly requirementRevisionId: string
  readonly requirementHash: string
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly unit: 'item' | 'request'
  readonly result: WorkloadResultRef
  readonly sourceHash: string
  readonly sourceRevisionId: string
  readonly sourceContext: EnterpriseEvidenceContext
  readonly target: WorkloadResultTarget
  readonly targetHash: string
  readonly metadataHash: string | null
  readonly rightsRevisionId: string
  readonly rightsHash: string
  readonly sourceStateRevisionId: string
  readonly checkedAt: string
  readonly applicability: WorkloadResultApplicability
  readonly reasonCodes: readonly string[]
}
export type RegisteredWorkloadQuality =
  | {
      readonly status: 'calculated'
      readonly value: string
      readonly metric: 'joint_quality_slo_pass_rate'
      readonly scope: 'measured_subset'
      readonly confidence: 'assumed' | 'observed'
    }
  | { readonly status: 'unknown'; readonly reasonCode: string }
export interface RegisteredWorkloadResultPacket {
  readonly binding: WorkloadResultBinding | null
  readonly applicability: WorkloadResultApplicability
  readonly quality: RegisteredWorkloadQuality
  readonly metadata: WorkloadResultMetadata | null
  readonly counts: {
    readonly evaluated: string
    readonly jointPassed: string
    readonly missing: string | null
  } | null
  readonly checks: readonly WorkloadEligibilityCheck[]
  readonly missingConditions: readonly string[]
  readonly reasonCodes: readonly string[]
  readonly provenance: EnterpriseProvenance
}
export function assertWorkloadFixedIdentifier(value: string, field: string): void {
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value) ||
    /^(latest|current|head)$/i.test(value)
  )
    throw new InvalidInputError(field, 'alias가 아닌 명시 등록 고정 식별자가 필요합니다.')
}
export function assertWorkloadHash(value: string, field: string): void {
  if (!/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError(field, '고정 SHA256 hash가 필요합니다.')
}
export function assertWorkloadResultTarget(value: WorkloadResultTarget): void {
  assertWorkloadFixedIdentifier(value.configurationKey, 'configurationKey')
  assertWorkloadFixedIdentifier(value.packRevisionId, 'packRevisionId')
  assertWorkloadHash(value.configurationHash, 'configurationHash')
  assertWorkloadHash(value.packHash, 'packHash')
  assertEnterpriseText(value.cohortId, 'cohortId', 200)
  if (value.split !== null) assertWorkloadFixedIdentifier(value.split, 'split')
  if (value.holdout !== null && typeof value.holdout !== 'boolean')
    throw new InvalidInputError('holdout', 'holdout 여부 또는 미확인이 필요합니다.')
}
export function assertWorkloadResultMetadata(value: WorkloadResultMetadata): void {
  assertWorkloadResultTarget(value)
  assertWorkloadHash(value.sourceHash, 'sourceHash')
  if (
    value.format !== 'registered-workload-result-metadata' ||
    value.version !== 1 ||
    !['full_population', 'sampled', 'synthetic_sample', 'unknown'].includes(value.sampleMethod) ||
    !['documented', 'observed', 'synthetic'].includes(value.basis)
  )
    throw new InvalidInputError('metadata', '지원하는 결과 metadata 형식과 근거 성격이 필요합니다.')
  for (const field of ['sampleCount', 'missingCount'] as const)
    if (value[field] !== null && !/^[0-9]{1,200}$/.test(value[field]))
      throw new InvalidInputError(field, '표본·누락 수는 0 이상의 정수 또는 미확인입니다.')
  for (const [field, limit, length] of [
    ['languages', 16, 40],
    ['capabilities', 32, 80],
  ] as const) {
    const values = value[field]
    if (
      !Array.isArray(values) ||
      values.length > limit ||
      new Set(values.map((v) => v.toLowerCase())).size !== values.length
    )
      throw new InvalidInputError(field, '중복 없는 한정된 평가 조건 목록이 필요합니다.')
    for (const item of values)
      if (
        typeof item !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(item) ||
        item.length > length
      )
        throw new InvalidInputError(field, '한정된 평가 조건 식별자가 필요합니다.')
  }
  if (
    value.contextTokens !== null &&
    (!Number.isSafeInteger(value.contextTokens) || value.contextTokens <= 0)
  )
    throw new InvalidInputError('contextTokens', '평가 문맥은 양의 정수 또는 미확인입니다.')
  if (value.maximumE2eMs !== null && !parseEnterpriseDecimal(value.maximumE2eMs).isPositive())
    throw new InvalidInputError('maximumE2eMs', '평가 SLO 한도는 양수 또는 미확인입니다.')
  if (value.qualityScoreThreshold !== null) {
    const score = parseEnterpriseDecimal(value.qualityScoreThreshold)
    if (score.isNegative() || score.compare(parseEnterpriseDecimal('1')) > 0)
      throw new InvalidInputError(
        'qualityScoreThreshold',
        '등록 평가의 개별 점수 한도는 0~1 또는 미확인입니다.',
      )
  }
}
export function assertWorkloadResultBinding(
  value: WorkloadResultBinding,
  scope: EnterpriseScope = value,
): void {
  assertEnterpriseScope(value)
  assertSameEnterpriseScope(scope, value)
  assertWorkloadResultTarget(value.target)
  assertEnterprisePeriod(value.period)
  for (const field of [
    'definitionRevisionId',
    'requirementRevisionId',
    'serviceId',
    'rightsRevisionId',
    'sourceStateRevisionId',
  ] as const)
    assertEnterpriseUuid(value[field], field)
  assertEnterpriseUuid(value.result.revisionId, 'result.revisionId')
  assertEnterpriseUuid(value.sourceRevisionId, 'sourceRevisionId')
  assertEvidenceContext(value.sourceContext)
  if (value.sourceContext.scope === 'organization')
    assertSameEnterpriseScope(value, value.sourceContext)
  else if (value.result.kind !== 'evidence')
    throw new InvalidInputError(
      'sourceContext',
      '내부 dataset/fact를 공개 원천 라벨로 바꿀 수 없습니다.',
    )
  if (value.result.kind === 'fact') {
    assertEnterpriseText(value.result.sourceId, 'result.sourceId', 200)
    assertEnterpriseText(value.result.sourceRecordKey, 'result.sourceRecordKey', 200)
    assertEnterpriseText(value.result.sourceRevision, 'result.sourceRevision', 200)
  }
  for (const field of [
    'definitionHash',
    'requirementHash',
    'sourceHash',
    'targetHash',
    'rightsHash',
  ] as const)
    assertWorkloadHash(value[field], field)
  assertWorkloadHash(value.result.payloadHash, 'result.payloadHash')
  if (value.metadataHash !== null) assertWorkloadHash(value.metadataHash, 'metadataHash')
  if (
    value.format !== 'workload-result-binding' ||
    value.version !== 1 ||
    !['dataset', 'fact', 'evidence'].includes(value.result.kind) ||
    !['direct', 'related', 'incompatible', 'unknown'].includes(value.applicability) ||
    !['item', 'request'].includes(value.unit)
  )
    throw new InvalidInputError('binding', '결과 binding의 형식·적용성·단위가 유효해야 합니다.')
  if (value.applicability === 'direct' && value.metadataHash === null)
    throw new InvalidInputError(
      'metadataHash',
      '직접 적용에는 등록 metadata의 고정 hash가 필요합니다.',
    )
  assertEnterpriseText(value.populationId, 'populationId', 200)
  assertEnterpriseTimestamp(value.checkedAt, 'checkedAt')
  if (value.reasonCodes.length > 100)
    throw new InvalidInputError('reasonCodes', '한정된 확인 이유가 필요합니다.')
  for (const reason of value.reasonCodes) assertEnterpriseText(reason, 'reasonCodes', 200)
}
