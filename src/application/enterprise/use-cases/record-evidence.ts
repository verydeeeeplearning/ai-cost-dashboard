import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEvidenceContext,
  assertEnterpriseEvidenceRevision,
  type EnterpriseEvidenceContext,
  type EnterpriseEvidenceCaptureRevision,
  type EnterpriseEvidenceRevision,
} from '@/domain/enterprise/evidence-source'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import type { EnterpriseCaptureSpec } from '@/domain/enterprise/source-rights'
import { evidenceCommand, type EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseEvidenceWriteContext } from '../ports/evidence-unit-of-work'
import { enterpriseRevisionHash } from '../revision-hash'
export interface EnterpriseRecordEvidenceInput {
  readonly sourceRevisionId: string
  readonly rightsRevisionId: string
  readonly capture: EnterpriseCaptureSpec
  readonly storage: EnterpriseEvidenceCaptureRevision['storage']
  readonly fields: Pick<
    EnterpriseEvidenceRevision,
    | 'obtainedBy'
    | 'method'
    | 'population'
    | 'measurementBoundary'
    | 'originalUnit'
    | 'completeness'
    | 'missingScope'
    | 'referenceRevisionId'
  > & { readonly syntheticDependency: boolean }
}
/** 원문 바이트 확인과 현재 이용권 검사는 같은 저장소 transaction에서 수행합니다. */
export class RecordEnterpriseEvidence {
  constructor(private readonly deps: EnterpriseEvidenceCommandDependencies) {}
  execute(
    actor: Actor,
    context: EnterpriseEvidenceContext,
    input: EnterpriseRecordEvidenceInput,
    rawBytes: Uint8Array | null = null,
    tx?: EnterpriseEvidenceWriteContext,
  ): Promise<{ capture: EnterpriseEvidenceCaptureRevision; evidence: EnterpriseEvidenceRevision }> {
    return evidenceCommand(this.deps, tx, async (ports) => {
      assertEvidenceContext(context)
      const current = await ports.evidenceAccess.requireEvidenceWrite(actor, context)
      assertEnterpriseUuid(input.sourceRevisionId, 'sourceRevisionId')
      assertEnterpriseUuid(input.rightsRevisionId, 'rightsRevisionId')
      const source = await ports.evidence.getSourceRevision(context, input.sourceRevisionId)
      const control = await ports.evidence.getSourceControl(context, input.sourceRevisionId)
      if (source === null || control === null) throw new PlatformError('NOT_FOUND')
      if (control.currentRightsRevisionId !== input.rightsRevisionId)
        throw new PlatformError('REVISION_CONFLICT')
      if (input.capture.sourceLocation !== source.sourceLocation)
        throw new PlatformError('VALIDATION_FAILED')
      const now = this.deps.clock.now()
      const meta = () => ({
        id: this.deps.ids.next(),
        entityId: this.deps.ids.next(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: current.userId,
      })
      const capture: EnterpriseEvidenceCaptureRevision = {
        ...meta(),
        context,
        sourceRevisionId: source.id,
        rightsRevisionId: input.rightsRevisionId,
        capture: { ...input.capture },
        storage: { ...input.storage },
      }
      assertEnterpriseRevision(capture)
      const fixedCapture = {
        ...capture,
        payloadHash: await enterpriseRevisionHash(capture, this.deps.hasher),
      }
      const evidence: EnterpriseEvidenceRevision = {
        ...meta(),
        context,
        sourceRevisionId: source.id,
        captureRevisionId: fixedCapture.id,
        rightsRevisionId: input.rightsRevisionId,
        provenance: {
          sourceKind: source.sourceKind,
          syntheticDependency:
            input.fields.syntheticDependency ||
            source.sourceKind === 'synthetic_fixture' ||
            (context.scope === 'organization' && context.dataMode === 'demo'),
        },
        obtainedBy: input.fields.obtainedBy,
        method: input.fields.method,
        population: input.fields.population,
        measurementBoundary: input.fields.measurementBoundary,
        originalUnit: input.fields.originalUnit,
        completeness: input.fields.completeness,
        missingScope: input.fields.missingScope,
        referenceRevisionId: input.fields.referenceRevisionId,
      }
      assertEnterpriseEvidenceRevision(evidence)
      const fixedEvidence = {
        ...evidence,
        payloadHash: await enterpriseRevisionHash(evidence, this.deps.hasher),
      }
      await ports.evidence.insertCapture(fixedCapture, rawBytes)
      await ports.evidence.insertEvidence(fixedEvidence)
      return { capture: fixedCapture, evidence: fixedEvidence }
    })
  }
}
