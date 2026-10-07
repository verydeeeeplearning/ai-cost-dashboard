import { randomUUID } from 'node:crypto'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import type { createWorkloadMappingFixture } from './enterprise-workload-mapping'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  evidenceCapture,
  evidenceBytes,
  evidenceRevision,
  fixedEvidenceRevision,
} from './enterprise-evidence'
import { USER_ID } from './platform-db'
/** 실제 typed DB adapter에 합성 고정 근거·권리·적용 판단을 저장한다. */
export async function seedWorkloadMappingEvidence(
  f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>,
) {
  const context = { scope: 'organization' as const, ...f.scope },
    now = f.context.now.toISOString(),
    source = fixedEvidenceRevision({ ...evidenceSource, context, sourceUnit: 'request' }),
    capture = fixedEvidenceRevision({ ...evidenceCapture, context }),
    evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      context,
      originalUnit: 'request',
      population: 'declared-cohort',
    }),
    state = fixedEvidenceRevision({ ...evidenceAvailable, context })
  const applications: EnterpriseApplicabilityRevision[] = f.services.map((s) =>
    fixedEvidenceRevision({
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: now,
      createdBy: USER_ID,
      context,
      evidenceContext: context,
      evidenceRevisionId: evidence.id,
      target: {
        type: 'business_service' as const,
        entityId: s.service.id,
        revisionId: s.revision.id,
      },
      status: 'exact',
      reviewedAs: 'general_reference',
      differences: [],
      reason: '합성 분할 가정의 고정 근거',
      reviewerId: USER_ID,
      reviewedAt: now,
    }),
  )
  await f.unitOfWork.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({ ...evidenceIdentity, context })
    await tx.evidence.saveSourceRevision(context, {
      revision: source,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveRightsRevision(context, {
      revision: evidenceRights,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    for (const a of applications) await tx.evidence.insertApplicability(a)
  })
  return {
    source,
    evidence,
    rights: evidenceRights,
    state,
    context,
    refs: applications.map((a) => ({
      scope: 'organization' as const,
      ...f.scope,
      dataType: 'telemetry' as const,
      revisionId: evidence.id,
      applicabilityRevisionId: a.id,
    })),
  }
}
