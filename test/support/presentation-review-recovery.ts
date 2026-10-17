import { z } from 'zod'
import type { createPresentationFixture } from './enterprise-presentation'
import { createPresentationSeedCommands } from '@/infrastructure/enterprise/presentation-seed-commands'
import {
  enterpriseEvidenceSourceSchema,
  enterpriseEvidenceRevisionSchema,
} from '@/infrastructure/persistence/enterprise-evidence-schema'
import type { PresentationReviewCase } from '@/infrastructure/enterprise/presentation-review-seed'
import { PlatformError } from '@/application/platform/platform-errors'

/** 권리 회수 전에 저장된 별도 적법 원문의 교체 참조를 사용합니다. 회수한 원문을 다시 열지 않습니다. */
export async function recoverPresentationReview(
  f: Awaited<ReturnType<typeof createPresentationFixture>>,
): Promise<readonly PresentationReviewCase[] | undefined> {
  const input = f.input,
    scope = { organizationId: input.organizationId, dataMode: 'demo' as const }
  const actor = await f.deps.currentActor.current()
  await f.deps.unitOfWork.readSnapshot((tx) =>
    tx.currentAccess.requireReadAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    }),
  )
  const commands = createPresentationSeedCommands(f.deps.hasher, input)
  const location =
    'document:presentation:' +
    (await commands.stable('evidence-document', 'CS-J06:restored:input')).slice(0, 32)
  const rows = await f.database.client.query<{ payload: unknown }>(
    `select r.payload from enterprise_evidence_source_revisions r join enterprise_evidence_sources s on s.scope_key=r.scope_key and s.current_revision_id=r.id where r.organization_id=$1 and r.data_mode='demo' and r.payload->>'sourceLocation'=$2`,
    [scope.organizationId, location],
  )
  if (!rows.rows.length) return undefined
  if (rows.rows.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
  const source = enterpriseEvidenceSourceSchema.parse(rows.rows[0]!.payload)
  await f.deps.unitOfWork.readSnapshot(async (tx) => {
    const control = await tx.evidence.getSourceControl(source.context, source.id)
    if (control?.state === 'access_restricted') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      source.context,
      source.id,
      ['read'],
      f.evidenceDeps.clock.now(),
    )
  })
  const documents = await f.database.client.query<{ payload: unknown }>(
    `select payload from enterprise_evidence_revisions where organization_id=$1 and data_mode='demo' and source_revision_id=$2 order by revision_no desc limit 1`,
    [scope.organizationId, source.id],
  )
  if (!documents.rows.length) return undefined
  const evidence = enterpriseEvidenceRevisionSchema.parse(documents.rows[0]!.payload)
  const ref = z
    .object({
      replaces: z.strictObject({
        caseId: z.uuid(),
        revisionId: z.uuid(),
        evaluationRunId: z.uuid(),
        sourceRevisionId: z.uuid(),
        evidenceRevisionId: z.uuid(),
      }),
    })
    .parse(JSON.parse(evidence.measurementBoundary ?? 'null')).replaces
  const denied = await f.deps.unitOfWork.readSnapshot(async (tx) => {
    const context = { scope: 'organization' as const, ...scope }
    const control = await tx.evidence.getSourceControl(context, ref.sourceRevisionId)
    const rights = control?.currentRightsRevisionId
      ? await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
      : null
    return rights?.permissions.read === 'denied'
  })
  return denied
    ? [
        {
          catalogKey: 'CS-J06',
          caseId: ref.caseId,
          revisionId: ref.revisionId,
          evaluationRunId: ref.evaluationRunId,
          reviews: [],
          selection: null,
          restricted: ref,
        },
      ]
    : undefined
}
