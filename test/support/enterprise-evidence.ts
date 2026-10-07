import { createHash } from 'node:crypto'
import { enterpriseEvidenceRevisionHash } from '@/infrastructure/persistence/enterprise-evidence-schema'
import type {
  EnterpriseEvidenceSourceRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceRevision,
  EnterpriseSourceStateRevision,
  EnterpriseSourceIdentity,
  EnterpriseEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import { ORG_ID, USER_ID } from './platform-db'

export const evidenceId = (value: number) =>
  `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`
export const EVIDENCE_TIME = '2026-10-07T00:00:00.000Z'
export const evidenceContext: EnterpriseEvidenceContext = {
  scope: 'organization',
  organizationId: ORG_ID,
  dataMode: 'customer',
}
export const evidenceBytes = new TextEncoder().encode(
  '시험용 원문입니다. 실제 외부 계약이나 이용 조건이 아닙니다.',
)
const meta = (id: number, entityId: number) => ({
  id: evidenceId(id),
  entityId: evidenceId(entityId),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: EVIDENCE_TIME,
  createdBy: USER_ID,
})
export function fixedEvidenceRevision<
  T extends {
    payloadHash: string
    id: string
    entityId: string
    revisionNo: number
    parentRevisionId: string | null
    schemaVersion: number
    createdAt: string
    createdBy: string
  },
>(value: T): T {
  return { ...value, payloadHash: enterpriseEvidenceRevisionHash(value) }
}
export const evidenceSource: EnterpriseEvidenceSourceRevision = fixedEvidenceRevision({
  ...meta(2102, 2101),
  context: evidenceContext,
  sourceKind: 'telemetry',
  publisher: '합성 시험 작성자',
  sourceLocation: 'upload:evidence-fixture',
  accessMethod: 'upload',
  sourceUnit: 'item',
  sourceSchemaVersion: 'fixture/1',
  catalogSourceId: null,
})
export const evidenceIdentity: EnterpriseSourceIdentity = {
  context: evidenceContext,
  id: evidenceSource.entityId,
  currentRevisionId: null,
  generation: 0,
  createdAt: EVIDENCE_TIME,
  updatedAt: EVIDENCE_TIME,
  createdBy: USER_ID,
}
export const evidenceRights: EnterpriseSourceRightsRevision = fixedEvidenceRevision({
  ...meta(2103, 2104),
  sourceRevisionId: evidenceSource.id,
  sourceKind: evidenceSource.sourceKind,
  checkedAt: EVIDENCE_TIME,
  evidenceLocation: 'document:synthetic-rights-fixture',
  permissions: {
    read: 'allowed',
    store: 'allowed',
    process: 'allowed',
    internal_report: 'allowed',
    external_report: 'unconfirmed',
    redistribute: 'unconfirmed',
  },
  validFrom: null,
  validUntil: null,
  attribution: null,
  restrictions: ['시험 fixture의 조건이며 실제 외부 이용권을 뜻하지 않습니다.'],
})
export const evidenceCapture: EnterpriseEvidenceCaptureRevision = fixedEvidenceRevision({
  ...meta(2105, 2106),
  context: evidenceContext,
  sourceRevisionId: evidenceSource.id,
  rightsRevisionId: evidenceRights.id,
  capture: {
    mode: 'stored',
    sourceLocation: evidenceSource.sourceLocation,
    storageLocation: `native:${createHash('sha256').update(evidenceBytes).digest('hex')}`,
    bodyStored: true,
    rawBytesHash: createHash('sha256').update(evidenceBytes).digest('hex'),
    capturedAt: EVIDENCE_TIME,
    mimeType: 'text/plain',
    encoding: 'UTF-8',
    byteLength: evidenceBytes.byteLength,
  },
  storage: { kind: 'native' },
})
export const evidenceRevision: EnterpriseEvidenceRevision = fixedEvidenceRevision({
  ...meta(2107, 2108),
  context: evidenceContext,
  sourceRevisionId: evidenceSource.id,
  captureRevisionId: evidenceCapture.id,
  rightsRevisionId: evidenceRights.id,
  provenance: { sourceKind: 'telemetry', syntheticDependency: true },
  obtainedBy: 'estimated',
  method: null,
  population: null,
  measurementBoundary: null,
  originalUnit: 'item',
  completeness: 'unknown',
  missingScope: null,
  referenceRevisionId: null,
})
export const evidenceAvailable: EnterpriseSourceStateRevision = fixedEvidenceRevision({
  ...meta(2109, 2110),
  context: evidenceContext,
  sourceRevisionId: evidenceSource.id,
  state: 'available',
  replacementRevisionId: null,
  reasonCode: 'SYNTHETIC_FIXTURE_REVIEWED',
})
