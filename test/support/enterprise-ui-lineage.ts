import type { TcaEvidenceBindingManifest } from '@/application/tca/documents'
import type { EnterpriseFixedEvidenceView } from '@/application/enterprise/dtos/evidence'
import type { TcaServerLedger } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import {
  nativeTcView,
  sharedNative,
  nativeScope,
  nativeId,
} from './enterprise-ui-native-selections'
import {
  evidenceSource,
  evidenceCapture,
  evidenceRevision,
  evidenceRights,
  fixedEvidenceRevision,
} from './enterprise-evidence'
const context = { ...nativeScope, scope: 'organization' as const }
const service = sharedNative.boundary.target
if (service.type !== 'service') throw new Error('합성 업무 경계 필요')
const source = fixedEvidenceRevision({
  ...evidenceSource,
  context,
  sourceKind: 'telemetry' as const,
})
const capture = fixedEvidenceRevision({ ...evidenceCapture, context })
const evidence = fixedEvidenceRevision({
  ...evidenceRevision,
  context,
  provenance: { sourceKind: 'telemetry' as const, syntheticDependency: true },
})
const rights = fixedEvidenceRevision({ ...evidenceRights, sourceKind: 'telemetry' as const })
const applicability = fixedEvidenceRevision({
  ...evidence,
  id: nativeId(970),
  entityId: nativeId(971),
  context,
  evidenceContext: context,
  evidenceRevisionId: evidence.id,
  target: {
    type: 'business_service' as const,
    entityId: service.serviceId,
    revisionId: service.serviceRevisionId,
  },
  status: 'exact' as const,
  reviewedAs: 'general_reference' as const,
  differences: [],
  reason: '합성 고정 업무',
  reviewerId: nativeId(202),
  reviewedAt: evidence.createdAt,
})
export const lineageEvidence: EnterpriseFixedEvidenceView = {
  fixed: { source, capture, evidence, rights, applicability },
  current: {
    state: 'available',
    rightsRevisionId: rights.id,
    uses: {
      read: { allowed: true, reason: null },
      store: { allowed: true, reason: null },
      process: { allowed: true, reason: null },
      internal_report: { allowed: true, reason: null },
      external_report: { allowed: true, reason: null },
      redistribute: { allowed: true, reason: null },
    },
    newAdoptionAllowed: true,
    reproduction: 'stored',
    reasonCode: null,
    replacementRevisionId: null,
    checkedAt: '2026-10-09T00:00:00Z',
  },
  syntheticDependency: true,
}
export const lineageBinding: TcaEvidenceBindingManifest = {
  lineRevisionId: sharedNative.revision.lines[0]!.id,
  ref: {
    ...context,
    dataType: 'telemetry',
    revisionId: evidence.id,
    applicabilityRevisionId: applicability.id,
  },
  source: { id: source.id, hash: source.payloadHash, schemaVersion: source.sourceSchemaVersion },
  capture: {
    id: capture.id,
    hash: capture.payloadHash,
    mode: capture.capture.mode,
    rawBytesHash: capture.capture.rawBytesHash,
    capturedAt: capture.capture.capturedAt,
  },
  evidence: {
    id: evidence.id,
    hash: evidence.payloadHash,
    referenceRevisionId: evidence.referenceRevisionId,
  },
  captureRights: { id: rights.id, hash: rights.payloadHash },
  processingRights: { id: rights.id, hash: rights.payloadHash },
  applicability: { id: applicability.id, hash: applicability.payloadHash },
}
export const lineageView = {
  ...nativeTcView,
  document: {
    ...nativeTcView.document!,
    inputManifest: { ...nativeTcView.document!.inputManifest, evidenceBindings: [lineageBinding] },
  },
}
export const lineageLedger: TcaServerLedger = {
  ...nativeScope,
  ledgerId: sharedNative.revision.entityId,
  generation: 7,
  boundary: { ...sharedNative.boundary, allocationPolicyRevisionId: null },
  revision: {
    ...sharedNative.revision,
    lines: sharedNative.revision.lines.map((l) => ({
      ...l,
      scope: { kind: 'unallocated' as const },
      evidence: [lineageBinding.ref],
    })),
  },
}
export const lineageRestricted = {
  ...lineageView,
  access: 'restricted' as const,
  document: null,
  sourceWarnings: [],
  restrictionCodes: ['EVIDENCE_ACCESS_REVOKED'],
}
