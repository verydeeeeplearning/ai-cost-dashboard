import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEvidenceContext,
  assertEnterpriseEvidenceSourceRevision,
  type EnterpriseEvidenceContext,
  type EnterpriseEvidenceSourceRevision,
  type EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceHead } from '../dtos/evidence'
import {
  assertEvidenceHead,
  evidenceCommand,
  type EnterpriseEvidenceCommandDependencies,
} from '../evidence-command'
import type { EnterpriseEvidenceWriteContext } from '../ports/evidence-unit-of-work'
import { enterpriseRevisionHash } from '../revision-hash'
export type EnterpriseEvidenceSourceInput = Pick<
  EnterpriseEvidenceSourceRevision,
  | 'sourceKind'
  | 'publisher'
  | 'sourceLocation'
  | 'accessMethod'
  | 'sourceUnit'
  | 'sourceSchemaVersion'
  | 'catalogSourceId'
>
export interface ReviseEnterpriseEvidenceInput {
  readonly sourceId: string | null
  readonly expected: EnterpriseEvidenceHead
  readonly fields: EnterpriseEvidenceSourceInput
  readonly correction: {
    readonly expected: EnterpriseEvidenceHead
    readonly reasonCode: string
  } | null
}
/** 후속 출처는 새 권리 검토가 필요합니다. 과거 캡처·평가·승인 payload를 재작성하지 않습니다. */
export class ReviseEnterpriseEvidence {
  constructor(private readonly deps: EnterpriseEvidenceCommandDependencies) {}
  execute(
    actor: Actor,
    context: EnterpriseEvidenceContext,
    input: ReviseEnterpriseEvidenceInput,
    tx?: EnterpriseEvidenceWriteContext,
  ): Promise<{
    source: EnterpriseEvidenceSourceRevision
    superseded: EnterpriseSourceStateRevision | null
  }> {
    return evidenceCommand(this.deps, tx, async (ports) => {
      assertEvidenceContext(context, input.fields.sourceKind)
      const current = await ports.evidenceAccess.requireEvidenceWrite(actor, context)
      assertEvidenceHead(input.expected)
      if (input.sourceId !== null) assertEnterpriseUuid(input.sourceId, 'sourceId')
      const identity =
        input.sourceId === null ? null : await ports.evidence.getSource(context, input.sourceId)
      if (input.sourceId !== null && identity === null) throw new PlatformError('NOT_FOUND')
      if (
        (identity?.generation ?? 0) !== input.expected.generation ||
        (identity?.currentRevisionId ?? null) !== input.expected.revisionId
      )
        throw new PlatformError('REVISION_CONFLICT')
      const previous =
        input.expected.revisionId === null
          ? null
          : await ports.evidence.getSourceRevision(context, input.expected.revisionId)
      if (input.expected.revisionId !== null && previous === null)
        throw new PlatformError('INTEGRITY_VIOLATION')
      if ((previous === null) !== (input.correction === null))
        throw new PlatformError('VALIDATION_FAILED')
      if (previous !== null && previous.sourceKind !== input.fields.sourceKind)
        throw new PlatformError('VALIDATION_FAILED')
      const now = this.deps.clock.now(),
        sourceId = identity?.id ?? this.deps.ids.next()
      const revision: EnterpriseEvidenceSourceRevision = {
        id: this.deps.ids.next(),
        entityId: sourceId,
        revisionNo: input.expected.generation + 1,
        parentRevisionId: input.expected.revisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: current.userId,
        context,
        sourceKind: input.fields.sourceKind,
        publisher: input.fields.publisher,
        sourceLocation: input.fields.sourceLocation,
        accessMethod: input.fields.accessMethod,
        sourceUnit: input.fields.sourceUnit,
        sourceSchemaVersion: input.fields.sourceSchemaVersion,
        catalogSourceId: input.fields.catalogSourceId,
      }
      assertEnterpriseEvidenceSourceRevision(revision)
      let superseded: EnterpriseSourceStateRevision | null = null
      if (previous !== null && input.correction !== null) {
        const correction = input.correction
        assertEvidenceHead(correction.expected)
        if (!/^[A-Z][A-Z0-9_]{0,99}$/.test(correction.reasonCode))
          throw new PlatformError('VALIDATION_FAILED')
        const control = await ports.evidence.getSourceControl(context, previous.id)
        if (control === null) throw new PlatformError('INTEGRITY_VIOLATION')
        if (
          control.stateGeneration !== correction.expected.generation ||
          control.currentStateRevisionId !== correction.expected.revisionId
        )
          throw new PlatformError('REVISION_CONFLICT')
        const prior =
          correction.expected.revisionId === null
            ? null
            : await ports.evidence.getSourceState(context, correction.expected.revisionId)
        if (correction.expected.revisionId !== null && prior === null)
          throw new PlatformError('INTEGRITY_VIOLATION')
        superseded = {
          id: this.deps.ids.next(),
          entityId: prior?.entityId ?? this.deps.ids.next(),
          revisionNo: correction.expected.generation + 1,
          parentRevisionId: correction.expected.revisionId,
          schemaVersion: 1,
          payloadHash: '0'.repeat(64),
          createdAt: now,
          createdBy: current.userId,
          context,
          sourceRevisionId: previous.id,
          state: 'superseded',
          replacementRevisionId: revision.id,
          reasonCode: correction.reasonCode,
        }
        superseded = {
          ...superseded,
          payloadHash: await enterpriseRevisionHash(superseded, this.deps.hasher),
        }
      }
      const source = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
      }
      if (identity === null)
        await ports.evidence.insertSource({
          context,
          id: sourceId,
          currentRevisionId: null,
          generation: 0,
          createdAt: now,
          updatedAt: now,
          createdBy: current.userId,
        })
      if (
        !(await ports.evidence.saveSourceRevision(context, {
          revision: source,
          expectedRevisionId: input.expected.revisionId,
          expectedGeneration: input.expected.generation,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (
        superseded !== null &&
        input.correction !== null &&
        !(await ports.evidence.saveSourceState(context, {
          revision: superseded,
          expectedRevisionId: input.correction.expected.revisionId,
          expectedGeneration: input.correction.expected.generation,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      return { source, superseded }
    })
  }
}
