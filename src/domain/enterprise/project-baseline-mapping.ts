import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'

/** 구형 승인 원본의 선택 기간을 명시적으로 해석합니다. 원본 승인과 투자 승인은 바꾸지 않습니다. */
export interface ProjectBaselineMappingRevision extends EnterpriseScope, EnterpriseRevision {
  readonly baselineId: string
  readonly projectId: string
  readonly sourceSnapshotHash: string
  readonly selectedPeriodIds: readonly string[]
  readonly period: EnterprisePeriod
  readonly budgetBasis: 'cash' | 'period_cost' | 'commitment'
  readonly interpretation: string
  readonly evidence: readonly EnterpriseEvidenceRef[]
}
export function assertProjectBaselineMappingRevision(
  mapping: ProjectBaselineMappingRevision,
): void {
  assertEnterpriseRevision(mapping)
  assertEnterpriseUuid(mapping.baselineId)
  assertEnterpriseUuid(mapping.projectId)
  assertEnterprisePeriod(mapping.period)
  if (
    !/^[a-f0-9]{64}$/.test(mapping.sourceSnapshotHash) ||
    mapping.selectedPeriodIds.length === 0 ||
    new Set(mapping.selectedPeriodIds).size !== mapping.selectedPeriodIds.length ||
    mapping.selectedPeriodIds.some((id) => !id.trim() || id.length > 200) ||
    !['cash', 'period_cost', 'commitment'].includes(mapping.budgetBasis) ||
    !mapping.interpretation.trim() ||
    mapping.interpretation.length > 2000 ||
    mapping.evidence.length === 0
  )
    throw new InvalidInputError(
      'mapping',
      '원본 해시·선택 기간·예산 기준·해석과 고정 검토 근거가 필요합니다.',
    )
  for (const evidence of mapping.evidence) assertEnterpriseEvidenceRef(evidence, mapping)
}
