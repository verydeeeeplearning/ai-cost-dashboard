import type { EnterpriseEvidenceRef, EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseScope,
  assertEnterpriseUuid,
} from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  normalizeSupportChargePolicy,
  type SupportChargePolicy,
  type SupportChargeResult,
} from './support-charge'

export interface SupportChargePolicyRevision extends EnterpriseScope, EnterpriseRevision {
  readonly boundaryRevisionId: string
  readonly name: string
  readonly policy: SupportChargePolicy
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly assumptions: readonly string[]
}
export interface SupportChargeFixedRef {
  readonly id: string
  readonly hash: string
}
export interface SupportChargeCalculation extends EnterpriseScope, EnterpriseRevision {
  readonly formulaVersion: 'support-charge/1'
  readonly boundary: SupportChargeFixedRef
  readonly sourceLedger: SupportChargeFixedRef
  readonly policy: SupportChargeFixedRef
  readonly outputLine: SupportChargeFixedRef
  readonly baseLines: readonly SupportChargeFixedRef[]
  readonly dependencyCalculations: readonly SupportChargeFixedRef[]
  readonly result: SupportChargeResult
}
export const SUPPORT_CHARGE_SOURCE_PREFIX = 'support-charge/1:'
export function supportChargeSourceId(tags: readonly string[]): string | null {
  const refs = tags.filter((tag) => tag.startsWith(SUPPORT_CHARGE_SOURCE_PREFIX))
  if (refs.length > 1)
    throw new InvalidInputError('tags', '지원료 비용 행은 하나의 고정 계산을 참조한다.')
  if (refs.length === 0) return null
  const id = refs[0]!.slice(SUPPORT_CHARGE_SOURCE_PREFIX.length)
  assertEnterpriseUuid(id, 'supportChargeCalculationId')
  return id
}
export function assertSupportChargePolicyRevision(value: SupportChargePolicyRevision): void {
  assertEnterpriseScope(value)
  assertEnterpriseRevision(value)
  if (value.schemaVersion !== 1 || value.name.trim().length === 0 || value.name.length > 200)
    throw new InvalidInputError('supportPolicy', '지원료 정책의 형식과 이름이 필요하다.')
  assertEnterpriseUuid(value.boundaryRevisionId, 'boundaryRevisionId')
  normalizeSupportChargePolicy(value.policy)
  value.evidence.forEach((ref) => assertEnterpriseEvidenceRef(ref, value))
  if (value.policy.rateBasis !== 'declared_assumption' && value.evidence.length === 0)
    throw new InvalidInputError('evidence', '공시·계약 지원료는 고정 근거가 필요하다.')
  if (value.policy.rateBasis === 'declared_assumption' && value.assumptions.length === 0)
    throw new InvalidInputError('assumptions', '가정 지원료의 설명이 필요하다.')
  for (const text of value.assumptions)
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > 2000)
      throw new InvalidInputError('assumptions', '지원료 가정 설명이 유효해야 한다.')
}
