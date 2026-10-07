import { PlatformError } from '@/application/platform/platform-errors'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Actor } from '@/domain/platform/access/authorize'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import {
  assertEnterpriseSourceRightsRevision,
  type EnterpriseSourceRightsRevision,
} from '@/domain/enterprise/source-rights'
import { enterpriseRevisionHash } from '../revision-hash'
import { evidenceCommand } from '../evidence-command'
import type {
  EnterpriseEvidenceWriteContext,
  EnterpriseEvidenceUnitOfWork,
} from '../ports/evidence-unit-of-work'

export type EvidenceRightsReviewInput = Pick<
  EnterpriseSourceRightsRevision,
  'evidenceLocation' | 'permissions' | 'validFrom' | 'validUntil' | 'attribution' | 'restrictions'
>
export class ReviewEnterpriseSourceRights {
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
    sourceRevisionId: string,
    input: EvidenceRightsReviewInput,
    expected: { revisionId: string | null; generation: number },
    tx?: EnterpriseEvidenceWriteContext,
  ): Promise<EnterpriseSourceRightsRevision> {
    return evidenceCommand(this.deps, tx, async (tx) => {
      const current = await tx.evidenceAccess.requireEvidenceWrite(actor, context),
        source = await tx.evidence.getSourceRevision(context, sourceRevisionId),
        control = await tx.evidence.getSourceControl(context, sourceRevisionId)
      if (source === null || control === null) throw new PlatformError('NOT_FOUND')
      if (
        control.rightsGeneration !== expected.generation ||
        control.currentRightsRevisionId !== expected.revisionId
      )
        throw new PlatformError('REVISION_CONFLICT')
      const prior =
        expected.revisionId === null
          ? null
          : await tx.evidence.getRightsRevision(context, expected.revisionId)
      if (expected.revisionId !== null && prior === null)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const now = this.deps.clock.now()
      // 검토자·확인일·source 유형은 클라이언트 label에서 가져오지 않습니다.
      const revision: EnterpriseSourceRightsRevision = {
        id: this.deps.ids.next(),
        entityId: prior?.entityId ?? this.deps.ids.next(),
        revisionNo: expected.generation + 1,
        parentRevisionId: expected.revisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: current.userId,
        sourceKind: source.sourceKind,
        sourceRevisionId: source.id,
        checkedAt: now,
        evidenceLocation: input.evidenceLocation,
        permissions: input.permissions,
        validFrom: input.validFrom,
        validUntil: input.validUntil,
        attribution: input.attribution,
        restrictions: input.restrictions,
      }
      assertEnterpriseSourceRightsRevision(revision)
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
      }
      if (
        !(await tx.evidence.saveRightsRevision(context, {
          revision: fixed,
          expectedRevisionId: expected.revisionId,
          expectedGeneration: expected.generation,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      return fixed
    })
  }
}
