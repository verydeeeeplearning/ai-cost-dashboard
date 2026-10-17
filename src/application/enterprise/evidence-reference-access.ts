import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseUuid,
  type EnterpriseEvidenceRef,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type {
  EnterpriseApplicabilityTarget,
  EnterpriseEvidenceContext,
  EnterpriseFixedEvidenceBinding,
} from '@/domain/enterprise/evidence-source'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export function evidenceTargets(
  targets: readonly DecisionTarget[],
): readonly EnterpriseApplicabilityTarget[] {
  return targets.flatMap((target): EnterpriseApplicabilityTarget[] =>
    target.type === 'service'
      ? [
          {
            type: 'business_service',
            entityId: target.serviceId,
            revisionId: target.serviceRevisionId,
          },
        ]
      : target.type === 'resource'
        ? [
            {
              type: 'resource_pool',
              entityId: target.resourceId,
              revisionId: target.resourceRevisionId,
            },
          ]
        : target.type === 'contract'
          ? [
              {
                type: 'commercial_contract',
                entityId: target.contractId,
                revisionId: target.contractRevisionId,
              },
            ]
          : [],
  )
}

/** 자료 종류만으로 접근을 허용하지 않고 고정 대상·capture·권리 계보를 서버에서 복원한다. */
export async function requireEvidenceReferenceAccess(
  tx: Pick<EnterpriseReadPorts, 'evidence'>,
  context: RequestContext,
  scope: EnterpriseScope,
  references: readonly EnterpriseEvidenceRef[],
  targets: readonly EnterpriseApplicabilityTarget[],
  purpose: 'read' | 'process' | 'internal_report',
): Promise<void> {
  for (const ref of references.toSorted((a, b) =>
    `${a.revisionId}:${a.applicabilityRevisionId}`.localeCompare(
      `${b.revisionId}:${b.applicabilityRevisionId}`,
    ),
  )) {
    assertEnterpriseEvidenceRef(ref, scope)
    // 기존 순수 합성 가정의 불투명 버전은 실제 출처나 현재 이용권을 주장하지 않는다.
    if (
      ref.scope === 'public' &&
      ref.dataType === 'synthetic_fixture' &&
      !/^[a-f0-9-]{36}$/i.test(ref.revisionId)
    )
      continue
    // 공개 catalog의 고정 문자열 ID와 채택된 capture/applicability UUID는 별도 계약이다.
    // 미채택 공개 ID를 UUID 열에 전달하지 않고 저장된 binding 부재와 같은 오류로 거부한다.
    try {
      assertEnterpriseUuid(ref.revisionId, 'evidenceRevisionId')
      assertEnterpriseUuid(ref.applicabilityRevisionId, 'applicabilityRevisionId')
    } catch {
      throw new PlatformError('NOT_FOUND')
    }
    const contexts: EnterpriseEvidenceContext[] = [
      { scope: 'organization', ...scope },
      ...(ref.scope === 'public' ? [{ scope: 'public' as const }] : []),
    ]
    let binding: EnterpriseFixedEvidenceBinding | null = null
    for (const candidate of contexts) {
      for (const target of targets) {
        const fixed = await tx.evidence.readFixedEvidenceBinding(
          candidate,
          ref.revisionId,
          ref.applicabilityRevisionId,
          target.revisionId,
        )
        if (!fixed) continue
        const actual = fixed.applicability.target
        if (
          actual.type !== target.type ||
          (actual.type !== 'catalog_reference' &&
            target.type !== 'catalog_reference' &&
            !same(actual.entityId, target.entityId))
        )
          throw new PlatformError('NOT_FOUND')
        binding = fixed
        break
      }
      if (binding) break
    }
    if (!binding) throw new PlatformError('NOT_FOUND')
    const source = binding.source
    if (
      source.sourceKind !== ref.dataType ||
      (ref.scope === 'public') !== (source.context.scope === 'public')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const control = await tx.evidence.getSourceControl(source.context, source.id)
    const rights = control?.currentRightsRevisionId
      ? await tx.evidence.getRightsRevision(source.context, control.currentRightsRevisionId)
      : null
    if (!control || !rights) throw new PlatformError('VALIDATION_REQUIRED')
    if (control.state === 'access_restricted') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const uses =
      purpose === 'process'
        ? (['read', 'process', 'internal_report'] as const)
        : purpose === 'internal_report'
          ? (['read', 'internal_report'] as const)
          : (['read'] as const)
    const denied = uses
      .map((use) => decideEnterpriseSourceUse(rights, use, context.now.toISOString()))
      .filter((decision) => !decision.allowed)
    if (
      denied.some((decision) => ['denied', 'expired', 'not_effective'].includes(decision.reason!))
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    if (denied.length) throw new PlatformError('VALIDATION_REQUIRED')
    if (purpose === 'internal_report')
      await tx.evidence.requireCurrentRights(
        source.context,
        source.id,
        uses,
        context.now.toISOString(),
      )
    if (purpose === 'process') {
      if (control.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      if (binding.applicability.status === 'not_applicable')
        throw new PlatformError('VALIDATION_BLOCKED')
      await tx.evidence.requireCurrentRights(
        source.context,
        source.id,
        uses,
        context.now.toISOString(),
      )
    }
  }
}
