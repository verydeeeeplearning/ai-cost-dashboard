import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { seedEvidence } from '../../support/publication-db'
import { seedPlatformIdentity, USER_ID } from '../../support/platform-db'
import { DbPipelineStateStore } from '@/infrastructure/db/repositories/pipeline-state-store'
import { ReadReferenceManifest } from '@/application/reference-data/read-reference-manifest'
import { DbPublishedManifestStore } from '@/infrastructure/db/repositories/published-manifest-store'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { DbEvidenceStore } from '@/infrastructure/db/repositories/db-evidence-store'
import { createHash } from 'node:crypto'
import { referenceDataHash } from '@/infrastructure/persistence/published-data-manifest-schema'
import type {
  PublishedDataManifest,
  PublishedDataAsset,
} from '@/domain/reference-data/published-data-manifest'
import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'

const now = new Date('2026-10-15T00:00:00.000Z')
const policy: SourcePipelinePolicy = {
  sourceKey: 'fixture-economic',
  researchGroupId: 'F03',
  kind: 'economic',
  intervalDays: 7,
  nextReleaseAt: null,
  extraction: 'verified_extractor',
  autoPublish: false,
  rights: {
    store: true,
    publish: true,
    redistribute: true,
    offline: true,
    requiresCurrentCheck: false,
    evidence: 'fixture:license',
    checkedAt: now.toISOString(),
    validUntil: null,
  },
  fields: ['unit', 'period', 'value'],
  consumers: ['enterprise'],
  holdReason: null,
}
function manifest(
  generation: number,
  previousSnapshotId: string | null = null,
): PublishedDataManifest {
  const content = { unit: 'annual_percent', observationDate: '2024-11-28', value: '3' }
  const asset: PublishedDataAsset = {
    key: 'economic:rate',
    sourceKey: policy.sourceKey,
    kind: 'economic',
    revisionId: 'fixture-rate-1',
    content,
    contentHash: referenceDataHash(content),
    runId: null,
    evidenceHashes: [],
    validationPolicy: 'fixture/1',
    rights: policy.rights,
    times: {
      announcedAt: '2024-11-28',
      observationStart: '2024-11-28',
      observationEnd: '2024-11-28',
      effectiveFrom: '2024-11-28',
      effectiveUntil: null,
      collectedAt: now.toISOString(),
      verifiedAt: now.toISOString(),
      publishedAt: now.toISOString(),
    },
  }
  const body = {
    schemaVersion: 1 as const,
    snapshotId: randomUUID(),
    generation,
    previousSnapshotId,
    createdAt: now.toISOString(),
    policyVersion: 'reference-pipeline/1',
    assets: [asset],
  }
  return { ...body, contentHash: referenceDataHash(body) }
}
describe('파이프라인 실행과 공개 묶음 저장', () => {
  let database: TestDatabase
  let state: DbPipelineStateStore
  let store: DbPublishedManifestStore
  beforeAll(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    state = new DbPipelineStateStore(database.db)
    store = new DbPublishedManifestStore(database.db)
    await state.savePolicy(policy, USER_ID, now)
  })
  afterAll(async () => {
    await database.close()
  })
  it('중복 lease를 거부하고 만료한 실행을 복구한다', async () => {
    const { runId } = await seedEvidence(database.client)
    const token = randomUUID()
    expect(await state.claim(runId, token, now, new Date(now.getTime() + 60_000))).toBe(true)
    expect(await state.claim(runId, randomUUID(), now, new Date(now.getTime() + 60_000))).toBe(
      false,
    )
    expect(
      await state.claim(
        runId,
        randomUUID(),
        new Date(now.getTime() + 60_001),
        new Date(now.getTime() + 120_000),
      ),
    ).toBe(true)
  })
  it('같은 원문은 실행 참조만 추가하고 바이트를 한 번 저장한다', async () => {
    const first = await seedEvidence(database.client)
    const second = await seedEvidence(database.client)
    const bytes = new TextEncoder().encode('new shared raw bytes')
    const rawHash = createHash('sha256').update(bytes).digest('hex')
    const repo = new DrizzleIngestionRepository(database.db)
    const records = []
    for (const seed of [first, second])
      records.push(
        await repo.addEvidence({
          id: randomUUID(),
          sourceId: seed.sourceId,
          runId: seed.runId,
          scope: { kind: 'public' },
          sourceUrl: 'https://fixture.example/prices',
          pageIndex: 1,
          rawHash,
          byteLength: bytes.byteLength,
          contentType: 'text/plain',
          observedAt: now,
          parserVersion: 'price-file/1',
          bytes,
          safeResponseMetadata: {},
        }),
      )
    const blobs = await database.client.query(
      'select raw_hash from source_evidence_blobs where raw_hash=$1',
      [rawHash],
    )
    expect(blobs.rows).toHaveLength(1)
    expect(
      (await new DbEvidenceStore(database.db).readFile(records[0]!.id, [{ kind: 'public' }]))
        ?.bytes,
    ).toEqual(bytes)
  })
  it('generation 충돌을 거부하고 이전 묶음 선택 이력을 보존한다', async () => {
    const first = manifest(1)
    expect(await store.publish(first, 0)).toBe(true)
    const second = manifest(2, first.snapshotId)
    expect(await store.publish(second, 1)).toBe(true)
    expect(await store.publish(manifest(2, first.snapshotId), 1)).toBe(false)
    expect(await store.select(first.snapshotId, 2, USER_ID, now)).toBe(true)
    expect(await store.generation()).toBe(3)
    expect((await store.current())?.snapshotId).toBe(first.snapshotId)
    expect(await store.find(second.snapshotId)).toEqual(second)
  })
  it('현재 재배포 권리는 별도 응답으로 확인하고 불변 발행 내용은 바꾸지 않는다', async () => {
    const current = (await store.current())!
    await state.savePolicy(
      { ...policy, rights: { ...policy.rights, redistribute: false } },
      USER_ID,
      now,
    )
    const response = await new ReadReferenceManifest(store, {
      now: () => now.toISOString(),
    }).execute()
    expect(response.currentRights[current.assets[0]!.key]?.redistribute).toBe(false)
    expect(response.manifest?.contentHash).toBe(current.contentHash)
    expect(response.manifest?.assets[0]?.rights.redistribute).toBe(true)
    await state.savePolicy(policy, USER_ID, now)
  })
  it('현재 권리를 회수하면 고정 원문을 보존하고 사용을 거부한다', async () => {
    const current = (await store.current())!
    await state.savePolicy({ ...policy, holdReason: 'RIGHTS_WITHDRAWN' }, USER_ID, now)
    await expect(store.assertReadable(current.assets[0]!, now)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(await store.find(current.snapshotId)).toEqual(current)
  })
  it('발행 원문과 감사 이력의 수정·삭제를 DB에서 거부한다', async () => {
    await expect(database.client.query('delete from published_data_manifests')).rejects.toThrow()
    await expect(
      database.client.query("update reference_pipeline_events set code='changed'"),
    ).rejects.toThrow()
  })
})
