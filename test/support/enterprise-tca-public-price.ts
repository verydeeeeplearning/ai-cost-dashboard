import { createHash, randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { createEnterpriseLineageFixedRecords } from './enterprise-lineage-fixed-records'
import {
  evidenceSource,
  evidenceCapture,
  evidenceRevision,
  evidenceRights,
  evidenceAvailable,
  evidenceBytes,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from './enterprise-evidence'
import { USER_ID } from './platform-db'

/** 실제 고객 자료 없이 기존 catalog+evidence 원문/권리/적용 저장 계약으로 합성 공개 단가를 고정한다. */
export async function seedTcaPublicPrice(
  f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>,
) {
  const catalogId = randomUUID(),
    runId = randomUUID(),
    rawId = randomUUID(),
    referenceId = randomUUID()
  const price: PriceRevision = {
    id: referenceId,
    scope: { kind: 'public' },
    logicalKey: 'price:demo-gpu-hour',
    modelId: null,
    optionId: 'demo-gpu',
    provider: 'synthetic-fixture',
    channel: 'direct',
    region: 'demo',
    dimension: 'gpu_hour',
    unitQuantity: '1',
    rate: '6.88',
    currency: 'USD',
    conditions: { billingPeriod: 'hour' },
    effectiveFrom: '2026-01-01',
    effectiveUntil: null,
    effectiveDateStatus: 'confirmed',
    evidenceIds: [rawId],
    conversionFxRevisionId: null,
    contentHash: '0'.repeat(64),
  }
  const { id: omittedId, contentHash: omittedHash, ...payload } = price
  void omittedId
  void omittedHash
  const hash = createHash('sha256').update(canonicalJson(payload)).digest('hex')
  const location = 'https://fixture.invalid/demo-gpu-hour'
  await f.database.client.query(
    "insert into catalog_sources(id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours) values($1,'price','public',null,'fixture','fixture/1',false,24)",
    [catalogId],
  )
  await f.database.client.query(
    "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by) values($1,$2,'public','manual_import','fixture-public-price','fixture/1','completed',$3,'fixture',$4)",
    [runId, catalogId, EVIDENCE_TIME, USER_ID],
  )
  await f.database.client.query(
    "insert into source_evidence(id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version) values($1,$2,$3,'public',$4,0,$5,$6,$7,'text/plain',$8,'fixture/1')",
    [
      rawId,
      catalogId,
      runId,
      location,
      createHash('sha256').update(evidenceBytes).digest('hex'),
      evidenceBytes,
      evidenceBytes.byteLength,
      EVIDENCE_TIME,
    ],
  )
  await f.database.client.query(
    "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_at) values($1,'public','public','price',$2,1,$3::jsonb,$4,array[$5]::uuid[],$6,$7)",
    [referenceId, price.logicalKey, JSON.stringify(payload), hash, rawId, USER_ID, EVIDENCE_TIME],
  )
  await f.database.client.query(
    "insert into reference_revision_evidence(revision_id,evidence_id,scope_key) values($1,$2,'public')",
    [referenceId, rawId],
  )
  const context = { scope: 'public' as const }
  const source = fixedEvidenceRevision({
    ...evidenceSource,
    id: randomUUID(),
    entityId: randomUUID(),
    context,
    sourceKind: 'official_price' as const,
    sourceLocation: location,
    accessMethod: 'existing_catalog' as const,
    catalogSourceId: catalogId,
  })
  const rights = fixedEvidenceRevision({
    ...evidenceRights,
    id: randomUUID(),
    entityId: randomUUID(),
    sourceRevisionId: source.id,
    sourceKind: source.sourceKind,
  })
  const state = fixedEvidenceRevision({
    ...evidenceAvailable,
    id: randomUUID(),
    entityId: randomUUID(),
    context,
    sourceRevisionId: source.id,
  })
  if (evidenceCapture.capture.mode !== 'stored') throw new Error('stored 합성 계약 필요')
  const capture = fixedEvidenceRevision({
    ...evidenceCapture,
    id: randomUUID(),
    entityId: randomUUID(),
    context,
    sourceRevisionId: source.id,
    rightsRevisionId: rights.id,
    capture: {
      ...evidenceCapture.capture,
      sourceLocation: location,
      storageLocation: `catalog:${rawId}`,
    },
    storage: { kind: 'catalog' as const, evidenceId: rawId },
  })
  const revision = fixedEvidenceRevision({
    ...evidenceRevision,
    id: randomUUID(),
    entityId: randomUUID(),
    context,
    sourceRevisionId: source.id,
    captureRevisionId: capture.id,
    rightsRevisionId: rights.id,
    provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
    referenceRevisionId: referenceId,
  })
  const applicability = fixedEvidenceRevision({
    ...f.applicability,
    id: randomUUID(),
    entityId: randomUUID(),
    evidenceContext: context,
    evidenceRevisionId: revision.id,
  })
  await f.uow.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({
      id: source.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: EVIDENCE_TIME,
      updatedAt: EVIDENCE_TIME,
      createdBy: USER_ID,
      context,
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
    await tx.evidence.saveSourceState(context, {
      revision: state,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.evidence.insertCapture(capture, null)
    await tx.evidence.insertEvidence(revision)
    await tx.evidence.insertApplicability(applicability)
  })
  return {
    price: { ...price, contentHash: hash },
    source,
    rights,
    revision,
    applicability,
    ref: {
      scope: 'public' as const,
      revisionId: revision.id,
      applicabilityRevisionId: applicability.id,
      dataType: 'official_price' as const,
    },
  }
}
