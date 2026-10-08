import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { priceRevisionOf, type PriceRevision } from '@/domain/platform/catalog/price-revision'
import {
  OpenRouterConnector,
  OPENROUTER_MODELS_URL,
  OPENROUTER_PARSER_VERSION,
} from '@/infrastructure/ingestion/openrouter/openrouter-connector'
import { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import releaseDocument from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import modelCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import type { createEnterpriseLineageFixedRecords } from './enterprise-lineage-fixed-records'
import { seedApprovedRevision } from './publication-db'
import {
  evidenceSource,
  evidenceRights,
  evidenceCapture,
  evidenceRevision,
  evidenceAvailable,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from './enterprise-evidence'
import { USER_ID } from './platform-db'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { valueOrThrow } from '@/application/errors'

export const J01_RAW_PATH = 'test/support/ingestion/openrouter-models.json'
export const J01_RAW_HASH = '720ce05018eb40a6a966fee0784b18e2db3816dcf81ccdfb89f7d7f2be7859f5'
export const J01_MODELS = ['perceptron/perceptron-mk1.5', 'fireworks/ember-1'] as const
export const J01_RELEASE_ID = 'j01-fixed-public-api-test'
export const j01Hash = (value: unknown) =>
  createHash('sha256').update(canonicalJson(value)).digest('hex')

/** 기존 고정 원문을 실제 커넥터로 읽는다. 요청·DNS·관측 시계는 합성이며 외부 접속은 없다. */
export async function readJ01PublicCandidates() {
  const bytes = new Uint8Array(await readFile(J01_RAW_PATH))
  const rawHash = createHash('sha256').update(bytes).digest('hex')
  if (rawHash !== J01_RAW_HASH) throw new Error('기존 공개 원문 바이트가 변경되었습니다.')
  const http = new SourceHttpClient(
    { origin: 'https://openrouter.ai', pathPrefixes: ['/api/v1/models'] },
    {
      fetch: async () => new Response(bytes, { headers: { 'content-type': 'application/json' } }),
      lookup: async () => ['93.184.216.34'],
      now: () => new Date(EVIDENCE_TIME),
      env: {},
    },
  )
  const page = await new OpenRouterConnector(http).fetchPage(null)
  const candidates = page.rows
    .filter(
      (row) =>
        (J01_MODELS as readonly string[]).includes(row.values.modelId) &&
        ['input_token', 'output_token'].includes(row.values.dimension),
    )
    .map(normalizePriceRow)
  if (
    candidates.length !== 4 ||
    candidates.some((row) => row.issues.some((issue) => issue.severity === 'blocking'))
  )
    throw new Error('고정 공개 두 후보의 정상 입력·출력 행이 필요합니다.')
  return { bytes, rawHash, page, candidates }
}

type Fixture = {
  readonly database: import('./db').TestDatabase
  readonly uow: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>['uow']
  readonly applicability: Awaited<
    ReturnType<typeof createEnterpriseLineageFixedRecords>
  >['applicability']
}

/** 실제 고정 공개 바이트와 합성 로컬 발행·권리·업무를 함께 저장한다. 실제 이용권·체결 계약 확인을 뜻하지 않는다. */
export async function seedJ01PublicCandidates(f: Fixture) {
  const fixed = await readJ01PublicCandidates()
  const sourceId = randomUUID(),
    runId = randomUUID(),
    rawId = randomUUID()
  await f.database.client.query(
    "insert into catalog_sources(id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours) values($1,'price','public',null,'openrouter-models',$2,false,24)",
    [sourceId, OPENROUTER_PARSER_VERSION],
  )
  await f.database.client.query(
    "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,finished_at,request_id,created_by) values($1,$2,'public','manual_import','j01-synthetic-capture',$3,'completed',$4,'j01-test',$5)",
    [runId, sourceId, OPENROUTER_PARSER_VERSION, EVIDENCE_TIME, USER_ID],
  )
  await f.database.client.query(
    "insert into source_evidence(id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version) values($1,$2,$3,'public',$4,0,$5,$6,$7,'application/json',$8,$9)",
    [
      rawId,
      sourceId,
      runId,
      OPENROUTER_MODELS_URL,
      fixed.rawHash,
      fixed.bytes,
      fixed.bytes.byteLength,
      EVIDENCE_TIME,
      OPENROUTER_PARSER_VERSION,
    ],
  )
  const prices: PriceRevision[] = []
  for (const candidate of fixed.candidates) {
    const { sourceRef, ...fields } = candidate.payload
    void sourceRef
    const payload = {
      ...fields,
      scope: { kind: 'public' as const },
      logicalKey: candidate.logicalKey,
      evidenceIds: [rawId],
      conversionFxRevisionId: null,
    }
    const id = randomUUID(),
      contentHash = j01Hash(payload)
    const price = priceRevisionOf({
      ...payload,
      dimension: fields.dimension as PriceRevision['dimension'],
      id,
      contentHash,
    })
    await f.database.client.query(
      "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by,created_at) values($1,'public','public','price',$2,1,$3::jsonb,$4,array[$5]::uuid[],$6,$7)",
      [id, price.logicalKey, JSON.stringify(payload), contentHash, rawId, USER_ID, EVIDENCE_TIME],
    )
    await f.database.client.query(
      "insert into reference_revision_evidence(revision_id,evidence_id,scope_key) values($1,$2,'public')",
      [id, rawId],
    )
    prices.push(price)
  }
  const ids = prices.map((p) => p.id)
  const release = {
    ...releaseDocument,
    schemaVersion: 3,
    releaseId: J01_RELEASE_ID,
    title: 'J01 합성 발행의 실제 고정 공개 가격',
    publication: {
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      referenceRevisionIds: ids,
    },
  }
  const catalog = { ...modelCatalog, releaseId: J01_RELEASE_ID }
  const manifest = {
    schemaVersion: 1,
    source: 'publication',
    releaseHash: j01Hash(release),
    catalogHash: j01Hash(catalog),
    referenceRevisionIds: ids,
    basePublicReleaseId: null,
    contractPolicy: null,
  }
  valueOrThrow(
    await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(f.database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    }).execute({ releaseDocument, catalogDocument: modelCatalog, isDefault: true }),
  )
  const approved = await seedApprovedRevision(f.database.client)
  await f.database.client.transaction(async (tx) => {
    await tx.query(
      "insert into reference_releases(id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source) values($1,'public',$1,'USD','original-effective-date-unknown','unverified',$2::jsonb,$3,'publication')",
      [J01_RELEASE_ID, JSON.stringify(release), manifest.releaseHash],
    )
    await tx.query(
      'insert into model_catalogs(release_id,content,content_hash) values($1,$2::jsonb,$3)',
      [J01_RELEASE_ID, JSON.stringify(catalog), manifest.catalogHash],
    )
    await tx.query(
      "insert into catalog_release_manifests(release_id,scope_key,source,change_set_revision_id,approval_id,manifest,content_hash,published_by) values($1,'public','publication',$2,$3,$4::jsonb,$5,$6)",
      [
        J01_RELEASE_ID,
        approved.revisionId,
        approved.approvalId,
        JSON.stringify(manifest),
        j01Hash(manifest),
        USER_ID,
      ],
    )
    for (const p of prices)
      await tx.query(
        "insert into catalog_release_items(release_id,revision_id,logical_key,scope_key) values($1,$2,$3,'public')",
        [J01_RELEASE_ID, p.id, p.logicalKey],
      )
  })
  const bindings = []
  for (const price of prices) {
    const context = { scope: 'public' as const }
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      id: randomUUID(),
      entityId: randomUUID(),
      context,
      sourceKind: 'official_price' as const,
      publisher: 'OpenRouter 경유 고정 원문',
      sourceLocation: OPENROUTER_MODELS_URL,
      accessMethod: 'existing_catalog' as const,
      sourceUnit: 'USD/' + price.dimension,
      sourceSchemaVersion: OPENROUTER_PARSER_VERSION,
      catalogSourceId: sourceId,
    })
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
      sourceKind: source.sourceKind,
      evidenceLocation: 'document:j01-synthetic-rights-test-only',
      attribution: OPENROUTER_MODELS_URL,
      restrictions: [
        '합성 시험의 허용 설정입니다. 실제 공개 원문 이용권과 최초 수집일은 미확인입니다.',
      ],
    })
    const state = fixedEvidenceRevision({
      ...evidenceAvailable,
      id: randomUUID(),
      entityId: randomUUID(),
      context,
      sourceRevisionId: source.id,
    })
    const capture = fixedEvidenceRevision({
      ...evidenceCapture,
      id: randomUUID(),
      entityId: randomUUID(),
      context,
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: {
        mode: 'stored' as const,
        sourceLocation: OPENROUTER_MODELS_URL,
        storageLocation: `catalog:${rawId}`,
        bodyStored: true as const,
        rawBytesHash: fixed.rawHash,
        capturedAt: EVIDENCE_TIME,
        mimeType: 'application/json',
        encoding: 'UTF-8',
        byteLength: fixed.bytes.byteLength,
      },
      storage: { kind: 'catalog' as const, evidenceId: rawId },
    })
    const evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      id: randomUUID(),
      entityId: randomUUID(),
      context,
      sourceRevisionId: source.id,
      captureRevisionId: capture.id,
      rightsRevisionId: rights.id,
      provenance: { sourceKind: source.sourceKind, syntheticDependency: false },
      obtainedBy: 'reported' as const,
      originalUnit: price.dimension,
      referenceRevisionId: price.id,
      completeness: 'partial' as const,
      missingScope: '원문에 지역·적용일·고객 공수·재시도 측정·실제 이용권 확인이 없습니다.',
    })
    const applicability = fixedEvidenceRevision({
      ...f.applicability,
      id: randomUUID(),
      entityId: randomUUID(),
      evidenceContext: context,
      evidenceRevisionId: evidence.id,
      status: 'approximate' as const,
      differences: ['지역·적용일 미확인; 합성 업무 계획에 대한 일반 참고'],
      reason: '고정 공개 단가 참고이며 지역 exact·실고객 검증 아님',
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
      if (
        !(await tx.evidence.saveSourceRevision(context, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })) ||
        !(await tx.evidence.saveRightsRevision(context, {
          revision: rights,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })) ||
        !(await tx.evidence.saveSourceState(context, {
          revision: state,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('합성 공개 바인딩 CAS 실패')
      await tx.evidence.insertCapture(capture, null)
      await tx.evidence.insertEvidence(evidence)
      await tx.evidence.insertApplicability(applicability)
    })
    bindings.push({
      price,
      source,
      rights,
      applicability,
      ref: {
        scope: 'public' as const,
        dataType: 'official_price' as const,
        revisionId: evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    })
  }
  return { ...fixed, prices, bindings, rawId }
}
