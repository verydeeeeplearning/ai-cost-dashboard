import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEnterpriseApplicabilityRevision,
  type EnterpriseApplicabilityRevision,
  type EnterpriseEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import { enterpriseRevisionHash } from '../revision-hash'
import { evidenceCommand } from '../evidence-command'
import type {
  EnterpriseEvidenceWriteContext,
  EnterpriseEvidenceUnitOfWork,
} from '../ports/evidence-unit-of-work'

export type ApplicabilityReviewInput = Pick<
  EnterpriseApplicabilityRevision,
  | 'evidenceContext'
  | 'evidenceRevisionId'
  | 'target'
  | 'status'
  | 'reviewedAs'
  | 'differences'
  | 'reason'
>
/** 검토자의 id·검토 시각은 현재 actor와 서버 clock에서 만든다. client의 reviewer label은 사용하지 않는다. */
export class RecordEnterpriseApplicability {
  constructor(
    private readonly deps: {
      uow: EnterpriseEvidenceUnitOfWork
      clock: Clock
      ids: IdGenerator
      hasher: Hasher
    },
  ) {}
  execute(
    actor: Actor,
    context: EnterpriseEvidenceContext,
    input: ApplicabilityReviewInput,
    tx?: EnterpriseEvidenceWriteContext,
  ): Promise<EnterpriseApplicabilityRevision> {
    return evidenceCommand(this.deps, tx, async (tx) => {
      const current = await tx.evidenceAccess.requireEvidenceWrite(actor, context),
        now = this.deps.clock.now()
      const revision: EnterpriseApplicabilityRevision = {
        id: this.deps.ids.next(),
        entityId: this.deps.ids.next(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: current.userId,
        context,
        evidenceContext: input.evidenceContext,
        evidenceRevisionId: input.evidenceRevisionId,
        target: input.target,
        status: input.status,
        reviewedAs: input.reviewedAs,
        differences: [...input.differences],
        reason: input.reason,
        reviewerId: current.userId,
        reviewedAt: now,
      }
      assertEnterpriseApplicabilityRevision(revision)
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
      }
      await tx.evidence.insertApplicability(fixed)
      return fixed
    })
  }
}
