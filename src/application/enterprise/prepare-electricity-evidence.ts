import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceCommandDependencies } from './evidence-command'
import type { ObservationTransactionalPorts } from './ports/observation-unit-of-work'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import {
  ReviseEnterpriseEvidence,
  type ReviseEnterpriseEvidenceInput,
} from './use-cases/revise-evidence'
import {
  ReviewEnterpriseSourceRights,
  type EvidenceRightsReviewInput,
} from './use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from './use-cases/change-evidence-state'
import {
  RecordEnterpriseEvidence,
  type EnterpriseRecordEvidenceInput,
} from './use-cases/record-evidence'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EnterpriseScope } from '@/domain/enterprise/context'

/** 고정 공개 원문과 합성 설정을 기존 E02 명령으로 저장합니다. 고객·운영 연결은 만들지 않습니다. */
export async function prepareElectricityEvidence(
  c: RequestContext,
  scope: EnterpriseScope,
  tx: ObservationTransactionalPorts,
  dependencies: EnterpriseEvidenceCommandDependencies,
  input: {
    context: EnterpriseEvidenceContext
    evidenceId: string
    bytes: Uint8Array
    rawBytesHash: string
    source:
      | { revisionId: string }
      | {
          sourceId: string
          revisionId: string
          fields: ReviseEnterpriseEvidenceInput['fields']
          rights: EvidenceRightsReviewInput
        }
    fields: EnterpriseRecordEvidenceInput['fields']
    mimeType: string
    encoding: string | null
    reasonCode?: string
  },
) {
  const deps = { ...dependencies, clock: { now: () => c.now.toISOString() } }
  const prior = await tx.evidence.getEvidence(input.context, input.evidenceId)
  if (prior) return prior
  let source = await tx.evidence.getSourceRevision(input.context, input.source.revisionId)
  if (!source) {
    if (!('fields' in input.source))
      throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_SOURCE_NOT_REGISTERED')
    let sourceIndex = 0
    const sourceIds = [input.source.sourceId, input.source.revisionId]
    source = (
      await new ReviseEnterpriseEvidence({
        ...deps,
        ids: { next: () => sourceIds[sourceIndex++] ?? deps.ids.next() },
      }).execute(
        c.actor,
        input.context,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: input.source.fields,
        },
        tx,
      )
    ).source
    const rights = await new ReviewEnterpriseSourceRights(deps).execute(
      c.actor,
      input.context,
      source.id,
      input.source.rights,
      { revisionId: null, generation: 0 },
      tx,
    )
    await new ChangeEnterpriseEvidenceState(deps).execute(
      c.actor,
      input.context,
      source.id,
      { state: 'available', reasonCode: input.reasonCode ?? 'FIXED_ELECTRICITY_REFERENCE_READY' },
      { revisionId: null, generation: 0 },
      tx,
    )
    if (!rights.id) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const rights = await tx.evidence.requireCurrentRights(
    input.context,
    source.id,
    ['read', 'store', 'process', 'internal_report'],
    c.now.toISOString(),
  )
  let captureIndex = 0
  const { evidence } = await new RecordEnterpriseEvidence({
    ...deps,
    ids: { next: () => (++captureIndex === 3 ? input.evidenceId : deps.ids.next()) },
  }).execute(
    c.actor,
    input.context,
    {
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: {
        mode: 'stored',
        sourceLocation: source.sourceLocation,
        storageLocation: `native:${input.rawBytesHash}`,
        bodyStored: true,
        rawBytesHash: input.rawBytesHash,
        capturedAt: c.now.toISOString(),
        mimeType: input.mimeType,
        encoding: input.encoding,
        byteLength: input.bytes.byteLength,
      },
      storage: { kind: 'native' },
      fields: input.fields,
    },
    input.bytes,
    tx,
  )
  if (evidence.id !== input.evidenceId) throw new PlatformError('INTEGRITY_VIOLATION')
  await recordAuditEvent(
    c,
    {
      organizationId: scope.organizationId,
      action: 'enterprise.evidence.recorded',
      targetId: evidence.entityId,
      beforeRevisionId: null,
      afterRevisionId: evidence.id,
      details: {
        revisionId: evidence.id,
        generation: 1,
        dataMode: scope.dataMode,
        reasonCode: input.reasonCode ?? 'FIXED_ELECTRICITY_REFERENCE_READY',
      },
    },
    tx.audit,
  )
  return evidence
}
