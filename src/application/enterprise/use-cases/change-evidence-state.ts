import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEvidenceContext,
  type EnterpriseEvidenceContext,
  type EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceHead } from '../dtos/evidence'
import {
  assertEvidenceHead,
  evidenceCommand,
  type EnterpriseEvidenceCommandDependencies,
} from '../evidence-command'
import type { EnterpriseEvidenceWriteContext } from '../ports/evidence-unit-of-work'
import { enterpriseRevisionHash } from '../revision-hash'

export interface EnterpriseEvidenceStateInput {
  readonly state: 'available' | 'withdrawn' | 'access_restricted'
  readonly reasonCode: string
}
export class ChangeEnterpriseEvidenceState {
  constructor(private readonly deps: EnterpriseEvidenceCommandDependencies) {}
  execute(
    actor: Actor,
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    input: EnterpriseEvidenceStateInput,
    expected: EnterpriseEvidenceHead,
    tx?: EnterpriseEvidenceWriteContext,
  ): Promise<EnterpriseSourceStateRevision> {
    return evidenceCommand(this.deps, tx, async (ports) => {
      assertEvidenceContext(context)
      const current = await ports.evidenceAccess.requireEvidenceWrite(actor, context)
      assertEnterpriseUuid(sourceRevisionId, 'sourceRevisionId')
      assertEvidenceHead(expected)
      if (
        !['available', 'withdrawn', 'access_restricted'].includes(input.state) ||
        !/^[A-Z][A-Z0-9_]{0,99}$/.test(input.reasonCode)
      )
        throw new PlatformError('VALIDATION_FAILED')
      const control = await ports.evidence.getSourceControl(context, sourceRevisionId)
      if (control === null) throw new PlatformError('NOT_FOUND')
      if (
        control.currentStateRevisionId !== expected.revisionId ||
        control.stateGeneration !== expected.generation
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (['withdrawn', 'superseded'].includes(control.state) && input.state === 'available')
        throw new PlatformError('VALIDATION_BLOCKED')
      const prior =
        expected.revisionId === null
          ? null
          : await ports.evidence.getSourceState(context, expected.revisionId)
      if (expected.revisionId !== null && prior === null)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const now = this.deps.clock.now()
      if (input.state === 'available') {
        const rights =
          control.currentRightsRevisionId === null
            ? null
            : await ports.evidence.getRightsRevision(context, control.currentRightsRevisionId)
        if (rights === null || !decideEnterpriseSourceUse(rights, 'read', now).allowed)
          throw new PlatformError('VALIDATION_REQUIRED')
      }
      const revision: EnterpriseSourceStateRevision = {
        id: this.deps.ids.next(),
        entityId: prior?.entityId ?? this.deps.ids.next(),
        revisionNo: expected.generation + 1,
        parentRevisionId: expected.revisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: current.userId,
        context,
        sourceRevisionId,
        state: input.state,
        replacementRevisionId: null,
        reasonCode: input.reasonCode,
      }
      assertEnterpriseRevision(revision)
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
      }
      if (
        !(await ports.evidence.saveSourceState(context, {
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
