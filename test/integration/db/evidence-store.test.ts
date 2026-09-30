import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NewEvidence } from '@/application/platform/ports/ingestion'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import {
  DbEvidenceStore,
  UnavailableEvidenceStore,
} from '@/infrastructure/db/repositories/db-evidence-store'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import type { EvidenceStore } from '@/application/platform/ports/evidence-store'
import type { TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { createProjectHttpFixture } from '../../support/project-http'
import { linkEvidence, publishPublicRevision } from '../../support/publication-db'

const PUBLIC: ReferenceScope = { kind: 'public' }
const ORG: ReferenceScope = { kind: 'organization', organizationId: ORG_ID }
const SECOND_ORG: ReferenceScope = { kind: 'organization', organizationId: SECOND_ORG_ID }
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId

describe('DB 원문 근거 저장소', () => {
  let database: TestDatabase

  // 변경 세트와 발행 시험은 번들 릴리스(2026-06-workbook)를 편집 기반으로 사용하므로, 번들을 적재한 DB를 사용한다.
  beforeEach(async () => {
    database = (await createProjectHttpFixture()).database
  })
  afterEach(async () => database?.close())

  /** 범위의 출처·실행을 만들고, 원문 근거 1개를 저장한다. */
  async function store(
    scope: ReferenceScope,
    bytes: Uint8Array,
    sourceKind = 'price',
    target: TestDatabase = database,
  ) {
    const sourceId = randomUUID()
    const runId = randomUUID()
    const organizationId = scope.kind === 'public' ? null : scope.organizationId
    await target.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,freshness_hours)
       values ($1,$2,$3,$4,'manual_upload','price-file/1',24)`,
      [sourceId, sourceKind, scopeKeyOf(scope), organizationId],
    )
    const ingestion = new DrizzleIngestionRepository(target.db)
    await ingestion.insertRun({
      id: runId,
      sourceId,
      scope,
      trigger: 'manual_import',
      dedupKey: 'upload:' + runId,
      parserVersion: 'price-file/1',
      status: 'running',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'request-1',
      createdBy: USER_ID,
    })
    const evidence: NewEvidence = {
      id: randomUUID(),
      sourceId,
      runId,
      scope,
      sourceUrl: 'upload:prices.csv',
      pageIndex: 0,
      rawHash: sha256(bytes),
      byteLength: bytes.byteLength,
      contentType: 'text/csv',
      observedAt: new Date('2026-09-30T00:00:00.000Z'),
      parserVersion: 'price-file/1',
      bytes,
      safeResponseMetadata: {},
    }
    return ingestion.addEvidence(evidence)
  }

  it('원문 바이트를 문자열로 바꾸지 않고 저장한 그대로 읽고, 읽은 바이트의 SHA-256이 저장한 해시와 같다', async () => {
    // Arrange
    const bytes = Uint8Array.from([0x00, 0xff, 0xfe, 0x0d, 0x0a, 0xef, 0xbb, 0xbf, 0x41, 0x80])
    const evidence = await store(PUBLIC, bytes)

    // Act
    const file = await new DbEvidenceStore(database.db).readFile(evidence.id, [PUBLIC])

    // Assert
    expect(file).not.toBeNull()
    expect(Buffer.from(file!.bytes).equals(Buffer.from(bytes))).toBe(true)
    expect(sha256(file!.bytes)).toBe(evidence.rawHash)
    expect(file!.evidence).toMatchObject({
      id: evidence.id,
      byteLength: 10,
      contentType: 'text/csv',
    })
  })

  it('같은 원문도 범위마다 다른 근거로 저장하고, 허용하지 않은 범위의 근거는 없는 것으로 읽는다', async () => {
    // Arrange
    const bytes = new TextEncoder().encode('provider,rate\nA,1\n')
    const publicEvidence = await store(PUBLIC, bytes)
    const orgEvidence = await store(ORG, bytes)
    const reader = new DbEvidenceStore(database.db)

    // Act and Assert
    expect(orgEvidence.id).not.toBe(publicEvidence.id)
    expect(orgEvidence.rawHash).toBe(publicEvidence.rawHash)
    expect(await reader.readFile(orgEvidence.id, [PUBLIC])).toBeNull()
    expect(await reader.readFile(orgEvidence.id, [SECOND_ORG])).toBeNull()
    expect(await reader.readFile(publicEvidence.id, [ORG])).toBeNull()
    expect((await reader.readFile(orgEvidence.id, [SECOND_ORG, ORG]))?.evidence.id).toBe(
      orgEvidence.id,
    )
  })

  it('요약은 원문 바이트 없이 출처 종류와 공개 발행 여부를 반환한다', async () => {
    // Arrange
    const evidence = await store(ORG, new TextEncoder().encode('date,cost\n'), 'billing_csv')

    // Act
    const summary = await new DbEvidenceStore(database.db).findSummary(evidence.id)

    // Assert
    expect(summary).toMatchObject({
      id: evidence.id,
      scope: ORG,
      sourceKind: 'billing_csv',
      published: false,
    })
    expect(summary).not.toHaveProperty('bytes')
    expect(await new DbEvidenceStore(database.db).findSummary(randomUUID())).toBeNull()
  })

  it('정상 발행한 공개 릴리스의 항목에 연결한 공개 근거만 발행한 근거로 표시한다', async () => {
    // Arrange
    const evidence = await store(PUBLIC, new TextEncoder().encode('provider,rate\n'))
    const revisionId = randomUUID()
    await database.client.query(
      `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
       values ($1,'public','public','infrastructure','linked-evidence',1,'{}'::jsonb,$2,$3::uuid[],$4)`,
      [revisionId, 'd'.repeat(64), [evidence.id], USER_ID],
    )
    await linkEvidence(database.client, revisionId, [evidence.id])
    const reader = new DbEvidenceStore(database.db)
    const before = await reader.findSummary(evidence.id)

    // Act
    await publishPublicRevision(database.client, revisionId, 'linked-evidence')

    // Assert
    expect(before?.published).toBe(false)
    expect((await reader.findSummary(evidence.id))?.published).toBe(true)
  })

  it('DB를 설정하지 않았거나 읽기가 실패하면 원문을 0바이트로 바꾸지 않고 근거를 읽을 수 없다고 알린다', async () => {
    // Arrange
    const closing = (await createProjectHttpFixture()).database
    const evidence = await store(PUBLIC, new TextEncoder().encode('a'), 'price', closing)
    const reader = new DbEvidenceStore(closing.db)
    const unconfigured: EvidenceStore = new UnavailableEvidenceStore()
    await closing.close()

    // Act and Assert
    await expect(unconfigured.readFile(evidence.id, [PUBLIC])).rejects.toMatchObject({
      code: 'EVIDENCE_UNAVAILABLE',
    })
    await expect(unconfigured.findSummary(evidence.id)).rejects.toMatchObject({
      code: 'EVIDENCE_UNAVAILABLE',
    })
    await expect(reader.readFile(evidence.id, [PUBLIC])).rejects.toMatchObject({
      code: 'EVIDENCE_UNAVAILABLE',
    })
    await expect(reader.findSummary(evidence.id)).rejects.toMatchObject({
      code: 'EVIDENCE_UNAVAILABLE',
    })
  })
})
