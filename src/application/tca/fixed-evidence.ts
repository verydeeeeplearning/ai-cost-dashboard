import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseFixedEvidenceBinding } from '@/domain/enterprise/evidence-source'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'

export interface TcaFixedEvidence {
  readonly lineRevisionId: string
  readonly ref: EnterpriseEvidenceRef
  readonly binding: EnterpriseFixedEvidenceBinding
  readonly processingRights?: EnterpriseSourceRightsRevision
}
/** 과거 고정 binding만 읽는다. 현재 권리·철회 검사는 신규 계산과 응답 projection에서 별도로 한다. */
export async function readTcaEvidenceBindings(
  evidence: Pick<EnterpriseEvidenceRepository, 'readFixedEvidenceBinding'>,
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
): Promise<readonly TcaFixedEvidence[]> {
  const result: TcaFixedEvidence[] = []
  for (const line of lines)
    for (const ref of line.evidence) {
      if (boundary.target.type !== 'service')
        throw new PlatformError(
          'UNSUPPORTED_SCHEMA_VERSION',
          '근거 적용 대상을 가진 고정 업무 경계가 필요합니다.',
        )
      if (
        ref.scope === 'organization' &&
        (ref.organizationId !== boundary.organizationId || ref.dataMode !== boundary.dataMode)
      )
        throw new PlatformError('NOT_FOUND')
      const organization = {
        organizationId: boundary.organizationId,
        dataMode: boundary.dataMode,
        scope: 'organization' as const,
      }
      const targetId = boundary.target.serviceRevisionId
      const binding =
        (ref.scope === 'public'
          ? await evidence.readFixedEvidenceBinding(
              { scope: 'public' },
              ref.revisionId,
              ref.applicabilityRevisionId,
              targetId,
            )
          : null) ??
        (await evidence.readFixedEvidenceBinding(
          organization,
          ref.revisionId,
          ref.applicabilityRevisionId,
          targetId,
        ))
      if (binding === null) throw new PlatformError('NOT_FOUND')
      if (
        binding.evidence.context.scope !== ref.scope ||
        binding.source.sourceKind !== ref.dataType ||
        binding.applicability.target.type !== 'business_service' ||
        binding.applicability.target.entityId !== boundary.target.serviceId ||
        binding.applicability.status === 'not_applicable' ||
        (binding.evidence.provenance.syntheticDependency && !line.provenance.syntheticDependency) ||
        (line.origin === 'public_rate_estimate' && ref.scope !== 'public') ||
        (line.origin === 'organization_record' && ref.scope !== 'organization')
      )
        throw new PlatformError(
          'VALIDATION_FAILED',
          '비용행의 원천·합성·적용 범위가 고정 근거와 일치해야 합니다.',
        )
      result.push({ lineRevisionId: line.id, ref, binding })
    }
  return result
}
