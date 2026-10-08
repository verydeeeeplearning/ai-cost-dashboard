import { createHash, randomUUID } from 'node:crypto'
import { createEnterpriseEvidenceCoverage } from './enterprise-evidence-coverage'
import { fixedEvidenceRevision, evidenceRights } from './enterprise-evidence'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceKind } from '@/domain/enterprise/context'

/** 합성 고객형 자료: 외부 연결·실제 고객 수입·성과 승인을 뜻하지 않습니다. */
export const V2_SYNTHETIC_RAW_JSON =
  '{\n  "population":"support-inquiries-october", "baselineMinutes":160000, "alternativeMinutes":154800, "actualSavings":null, "explicitCredit":0\n}'
export const v2Hash = (value: string | Uint8Array) =>
  createHash('sha256').update(value).digest('hex')
export const V2_LABOR_HEADER =
  'sourceRecordKey,serviceId,definitionRevisionId,populationId,periodStart,periodEnd,timeZone,occurredAt,phase,roleId,economicEventId,valueStatus,quantity,unit,reasonCode'
export const v2LaborRow = (quantity: string, key: string, phase = 'baseline') =>
  `${key},00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002,support-inquiries-october,2026-10-01T00:00:00Z,2026-11-01T00:00:00Z,UTC,2026-10-06T09:00:00Z,${phase},reviewer,event-${key},known,${quantity},person_minute,`
export async function createV2AcceptanceFixture() {
  const f = await createEnterpriseEvidenceCoverage()
  async function syntheticCustomerSource(sourceKind: EnterpriseSourceKind) {
    const context: EnterpriseEvidenceContext = {
      scope: 'organization',
      organizationId: f.scope.organizationId,
      dataMode: 'customer',
    }
    const source = fixedEvidenceRevision({
      ...f.source,
      id: randomUUID(),
      entityId: randomUUID(),
      context,
      sourceKind,
      sourceLocation: 'upload:v2-synthetic-customer-shape',
      publisher: 'V2 합성 고객형 시험',
    })
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
      sourceKind,
    })
    await f.uow.writeSnapshot(async (tx) => {
      await tx.evidence.insertSource({
        context,
        id: source.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: source.createdAt,
        updatedAt: source.createdAt,
        createdBy: source.createdBy,
      })
      await tx.evidence.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.evidence.saveRightsRevision(context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    return { context, source, rights }
  }
  return { ...f, syntheticCustomerSource }
}
