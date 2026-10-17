import { describe, expect, it } from 'vitest'
import { HttpReferenceManifest } from '@/infrastructure/reference-data/http-reference-manifest'
import { referenceDataHash } from '@/infrastructure/persistence/published-data-manifest-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CreateManifestScenario } from '@/application/reference-data/create-manifest-scenario'
import { FakeReferenceDataRepository } from '../../../support/application'
import { createContainer } from '@/infrastructure/config/container'
import {
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
  createBundledModelPerformanceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'

function snapshot() {
  const time = '2026-10-15T00:00:00.000Z',
    content = { value: '1' }
  const body = {
    schemaVersion: 1 as const,
    snapshotId: '00000000-0000-4000-8000-000000000123',
    generation: 1,
    previousSnapshotId: null,
    createdAt: time,
    policyVersion: 'fixture/1',
    assets: [
      {
        key: 'economic:fixture',
        kind: 'economic' as const,
        revisionId: 'fixed/1',
        sourceKey: 'fixture',
        runId: null,
        validationPolicy: 'fixture/1',
        evidenceHashes: [],
        content,
        contentHash: referenceDataHash(content),
        rights: {
          store: true,
          publish: true,
          redistribute: true,
          offline: true,
          requiresCurrentCheck: false,
          evidence: 'fixture:license',
          checkedAt: time,
          validUntil: null,
        },
        times: {
          announcedAt: null,
          observationStart: '2024-01-01',
          observationEnd: '2024-12-31',
          effectiveFrom: null,
          effectiveUntil: null,
          collectedAt: time,
          verifiedAt: time,
          publishedAt: time,
        },
      },
    ],
  }
  return { ...body, contentHash: referenceDataHash(body) }
}
describe('공통 발행 묶음의 HTTP reader', () => {
  it('HTTP 파이프라인의 첫 묶음이 아직 없으면 개별 발행 head를 제품 반영으로 취급하지 않는다', async () => {
    const paths: string[] = []
    const container = createContainer({
      catalogMode: 'http',
      useReferencePipeline: true,
      fetchJson: async (path) => {
        paths.push(path)
        return path === '/api/reference-data/current'
          ? { status: 200, body: { manifest: null } }
          : { status: 503, body: {} }
      },
    })
    expect((await container.createDefaultScenario.execute()).ok).toBe(false)
    await expect(container.resolveCurrentDataBundle.execute()).rejects.toMatchObject({
      code: 'REFERENCE_DATA_UNAVAILABLE',
    })
    expect(paths.every((path) => path === '/api/reference-data/current')).toBe(true)
  })
  it('발행 묶음의 가격이 보류되면 현재 자료 조회도 번들 가격으로 우회하지 않는다', async () => {
    const manifest = snapshot()
    const container = createContainer({
      catalogMode: 'http',
      useReferencePipeline: true,
      fetchJson: async () => ({ status: 200, body: { manifest } }),
    })
    expect((await container.createDefaultScenario.execute()).ok).toBe(false)
    await expect(container.resolveCurrentDataBundle.execute()).rejects.toMatchObject({
      code: 'REFERENCE_DATA_UNAVAILABLE',
    })
  })
  it('동기화본이 없는 번들 실행은 같은 번들의 성능·가격을 쓰고 환율 API를 열지 않는다', async () => {
    const paths: string[] = []
    const container = createContainer({
      catalogMode: 'bundled',
      useReferencePipeline: true,
      fetchJson: async (path) => {
        paths.push(path)
        return { status: 503, body: {} }
      },
    })
    const created = await container.createDefaultScenario.execute()
    expect(created.ok).toBe(true)
    expect(
      await container.currentModelPerformance(
        (await createBundledModelPerformanceRepository().getSnapshot()).source,
      ),
    ).toBe(LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID)
    expect((await container.resolveCurrentDataBundle.execute()).modelPerformanceSnapshotId).toBe(
      LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
    )
    expect(container.exchangeRates).toBeNull()
    expect(paths.every((path) => path === '/api/reference-data/current')).toBe(true)
  })
  it('가격 자산이 보류된 묶음에서 개별 가격 head로 새 계산을 만들지 않는다', async () => {
    const created = await new CreateManifestScenario(new FakeReferenceDataRepository(), async () =>
      snapshot(),
    ).execute()
    expect(created).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_UNAVAILABLE' } })
  })
  it('이미 발행 묶음을 읽은 뒤의 503은 원장 head로 조용히 전환하지 않는다', async () => {
    let unavailable = false
    const session = new HttpReferenceManifest(
      async () =>
        unavailable ? { status: 503, body: null } : { status: 200, body: { manifest: snapshot() } },
      new Sha256Hasher(),
    )
    await session.current()
    unavailable = true
    await expect(session.refresh()).rejects.toMatchObject({ code: 'REFERENCE_DATA_UNAVAILABLE' })
  })
  it('묶음에 없는 환율·성능을 아직 묶음에 반영하지 않은 개별 head에서 가져오지 않는다', async () => {
    const manifest = snapshot()
    const session = new HttpReferenceManifest(async (path) => {
      if (path.startsWith('/api/reference-data/')) return { status: 200, body: { manifest } }
      throw new Error('발행하지 않은 원장의 직접 조회')
    }, new Sha256Hasher())
    expect((await session.fetch('/api/exchange-rates?from=USD&to=KRW&limit=10')).body).toEqual({
      items: [],
    })
    expect((await session.fetch('/api/model-performance/current')).body).toEqual({
      scope: { kind: 'public' },
      heads: [],
    })
  })
  it('고정 내용이 캐시에 있어도 현재 권리를 회수하면 조회를 거부한다', async () => {
    const manifest = snapshot()
    let revoked = false
    const session = new HttpReferenceManifest(
      async (path) =>
        path.includes('/snapshots/') && revoked
          ? { status: 403, body: null }
          : { status: 200, body: { manifest } },
      new Sha256Hasher(),
    )
    expect((await session.current())?.snapshotId).toBe(manifest.snapshotId)
    revoked = true
    await expect(
      session.fetch('/api/exchange-rates?from=USD&to=KRW&limit=10'),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_UNAVAILABLE' })
  })
})
