import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { syncReferenceData } from '../../../../scripts/data-sync.mjs'
import { referenceDataHash } from '@/infrastructure/persistence/published-data-manifest-schema'
import { readLocalReferenceManifest } from '@/infrastructure/reference-data/local-reference-manifest'

function snapshot(validUntil: string | null = null) {
  const rights = {
    store: true,
    publish: true,
    redistribute: true,
    offline: true,
    requiresCurrentCheck: false,
    evidence: 'fixture:license',
    checkedAt: '2026-10-15T00:00:00.000Z',
    validUntil,
  }
  const content = { value: '3', unit: 'percent', observationDate: '2024-11-28' }
  const body = {
    schemaVersion: 1 as const,
    snapshotId: '00000000-0000-4000-8000-000000001234',
    generation: 1,
    previousSnapshotId: null,
    createdAt: '2026-10-15T00:00:00.000Z',
    policyVersion: 'reference-pipeline/1',
    assets: [
      {
        key: 'economic:rate',
        kind: 'economic' as const,
        revisionId: 'rate/1',
        sourceKey: 'fixture',
        content,
        contentHash: referenceDataHash(content),
        evidenceHashes: [],
        runId: null,
        validationPolicy: 'fixture/1',
        rights,
        times: {
          announcedAt: '2024-11-28',
          observationStart: '2024-11-28',
          observationEnd: '2024-11-28',
          effectiveFrom: null,
          effectiveUntil: null,
          collectedAt: '2026-10-15T00:00:00.000Z',
          verifiedAt: '2026-10-15T00:00:00.000Z',
          publishedAt: '2026-10-15T00:00:00.000Z',
        },
      },
    ],
  }
  return { ...body, contentHash: referenceDataHash(body) }
}
describe('공개 발행 자료의 로컬 동기화', () => {
  it('전체 이용 거부 뒤 다른 정상 자료만 새로 동기화해도 과거 거부 자료를 다시 열지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-withdrawn-history-'))
    const now = new Date().toISOString(),
      first = snapshot()
    const response = (manifest: typeof first) =>
      new Response(
        JSON.stringify({
          data: {
            manifest,
            rightsCheckedAt: now,
            currentRights: Object.fromEntries(
              manifest.assets.map((asset) => [asset.key, asset.rights]),
            ),
          },
        }),
      )
    await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      now,
      fetcher: async () => response(first),
    })
    await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      now,
      fetcher: async () => new Response(null, { status: 403 }),
    })
    const { contentHash: oldHash, ...body } = first
    expect(oldHash).toMatch(/^[a-f0-9]{64}$/)
    const nextBody = {
      ...body,
      snapshotId: '00000000-0000-4000-8000-000000009876',
      generation: 2,
      assets: [{ ...first.assets[0]!, sourceKey: 'fixture-other' }],
    }
    const next = { ...nextBody, contentHash: referenceDataHash(nextBody) }
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          now,
          fetcher: async () => response(next),
        })
      ).status,
    ).toBe('synced')
    expect((await readLocalReferenceManifest(undefined, root))?.manifest.assets[0]?.sourceKey).toBe(
      'fixture-other',
    )
    await expect(readLocalReferenceManifest(first.snapshotId, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('일부 자료의 재배포가 철회되면 정상 자료는 동기화하고 과거 묶음의 철회 자료 사용도 차단한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-partial-withdrawal-'))
    const now = new Date().toISOString()
    const first = snapshot()
    const secondAsset = {
      ...first.assets[0]!,
      key: 'economic:other',
      sourceKey: 'fixture-other',
      revisionId: 'other/1',
    }
    const { contentHash: originalHash, ...original } = first
    expect(originalHash).toMatch(/^[a-f0-9]{64}$/)
    const initialBody = { ...original, assets: [...first.assets, secondAsset] }
    const initial = { ...initialBody, contentHash: referenceDataHash(initialBody) }
    const envelope = (manifest: typeof initial, revoked = false) =>
      new Response(
        JSON.stringify({
          data: {
            manifest,
            rightsCheckedAt: now,
            currentRights: Object.fromEntries(
              manifest.assets.map((asset) => [
                asset.key,
                { ...asset.rights, redistribute: !revoked || asset.key !== 'economic:rate' },
              ]),
            ),
          },
        }),
      )
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          now,
          fetcher: async () => envelope(initial),
        })
      ).status,
    ).toBe('synced')
    const nextBody = {
      ...initialBody,
      snapshotId: '00000000-0000-4000-8000-000000005678',
      generation: 2,
    }
    const next = { ...nextBody, contentHash: referenceDataHash(nextBody) }
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          now,
          fetcher: async () => envelope(next, true),
        })
      ).status,
    ).toBe('synced')
    expect(
      (await readLocalReferenceManifest(undefined, root))?.manifest.assets.map(
        (asset) => asset.key,
      ),
    ).toEqual(['economic:other'])
    await expect(readLocalReferenceManifest(initial.snapshotId, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      now,
      fetcher: async () => {
        throw new Error('offline')
      },
    })
    await expect(readLocalReferenceManifest(initial.snapshotId, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          now,
          fetcher: async () => envelope(next),
        })
      ).status,
    ).toBe('synced')
    expect(
      (await readLocalReferenceManifest(initial.snapshotId, root))?.manifest.assets,
    ).toHaveLength(2)
  })
  it('시간대 표기가 달라도 이미 만료한 재배포 권리로 동기화하지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-expiry-offset-'))
    const now = new Date().toISOString()
    const validUntil = new Date(Date.now() - 60_000 + 9 * 3_600_000)
      .toISOString()
      .replace('Z', '+09:00')
    const manifest = snapshot(validUntil)
    const result = await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      now,
      fetcher: async () =>
        new Response(
          JSON.stringify({
            data: {
              manifest,
              rightsCheckedAt: now,
              currentRights: Object.fromEntries(
                manifest.assets.map((asset) => [asset.key, asset.rights]),
              ),
            },
          }),
        ),
    })
    expect(result.status).toBe('offline')
    await expect(readFile(join(root, 'current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('동기화할 때 유효했던 권리도 오프라인 조회 시 만료하면 시간대와 무관하게 사용을 거부한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-offline-expiry-offset-'))
    const beforeExpiry = new Date(Date.now() - 3_600_000).toISOString()
    const validUntil = new Date(Date.now() - 60_000 + 9 * 3_600_000)
      .toISOString()
      .replace('Z', '+09:00')
    const manifest = snapshot(validUntil)
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          now: beforeExpiry,
          fetcher: async () =>
            new Response(
              JSON.stringify({
                data: {
                  manifest,
                  rightsCheckedAt: beforeExpiry,
                  currentRights: Object.fromEntries(
                    manifest.assets.map((asset) => [asset.key, asset.rights]),
                  ),
                },
              }),
            ),
        })
      ).status,
    ).toBe('synced')
    await expect(readLocalReferenceManifest(undefined, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('불변 묶음에 재배포 허용이 남아 있어도 현재 권리가 거부하면 내려받아 전환하지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-current-rights-')),
      manifest = snapshot(),
      now = '2026-10-15T00:00:00.000Z'
    const currentRights = Object.fromEntries(
      manifest.assets.map((asset) => [asset.key, { ...asset.rights, redistribute: false }]),
    )
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          fetcher: async () =>
            new Response(
              JSON.stringify({ data: { manifest, rightsCheckedAt: now, currentRights } }),
            ),
          now,
        })
      ).status,
    ).toBe('offline')
    await expect(readFile(join(root, 'current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('서버가 권리를 거부한 뒤에는 통신이 끊겨도 이전 파일 사용을 제한하고 재확인 뒤 복구한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-withdrawn-')),
      manifest = snapshot(),
      now = '2026-10-15T00:00:00.000Z'
    const allowed = async () =>
      new Response(
        JSON.stringify({
          data: {
            manifest,
            rightsCheckedAt: now,
            currentRights: Object.fromEntries(
              manifest.assets.map((asset) => [asset.key, asset.rights]),
            ),
          },
        }),
      )
    await syncReferenceData({ root, baseUrl: 'https://fixture.example', fetcher: allowed, now })
    const pointer = await readFile(join(root, 'current.json'), 'utf8')
    await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      fetcher: async () => new Response(null, { status: 403 }),
      now,
    })
    expect(await readFile(join(root, 'current.json'), 'utf8')).toBe(pointer)
    await expect(readLocalReferenceManifest(undefined, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      fetcher: async () => {
        throw new Error('offline')
      },
      now,
    })
    await expect(readLocalReferenceManifest(undefined, root)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await syncReferenceData({ root, baseUrl: 'https://fixture.example', fetcher: allowed, now })
    expect((await readLocalReferenceManifest(undefined, root))?.offline).toBe(false)
  })
  it('해시를 확인한 묶음만 전환하고 네트워크 실패 때 기존 파일을 보존한다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-'))
    const manifest = snapshot()
    const fetcher = async () =>
      new Response(
        JSON.stringify({
          data: {
            manifest,
            rightsCheckedAt: '2026-10-15T00:00:00.000Z',
            currentRights: Object.fromEntries(
              manifest.assets.map((asset) => [asset.key, asset.rights]),
            ),
          },
        }),
      )
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          fetcher,
          now: '2026-10-15T00:00:00.000Z',
        })
      ).status,
    ).toBe('synced')
    const before = await readFile(join(root, 'current.json'), 'utf8')
    const offline = await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      fetcher: async () => {
        throw new Error('offline')
      },
      now: '2026-10-16T00:00:00.000Z',
    })
    expect(offline.status).toBe('offline')
    expect(await readFile(join(root, 'current.json'), 'utf8')).toBe(before)
    const local = await readLocalReferenceManifest(undefined, root)
    expect(local?.offline).toBe(true)
    expect(local?.manifest.assets[0]?.times.observationStart).toBe('2024-11-28')
  })
  it('오프라인 재사용 또는 현재 권리 확인이 필요한 자료는 동기화에 포함하지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-rights-'))
    const value = snapshot()
    value.assets[0]!.rights.requiresCurrentCheck = true
    const manifest = {
      ...value,
      contentHash: referenceDataHash(
        Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'contentHash')),
      ),
    }
    const result = await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            data: {
              manifest,
              rightsCheckedAt: '2026-10-15T00:00:00.000Z',
              currentRights: Object.fromEntries(
                manifest.assets.map((asset) => [asset.key, asset.rights]),
              ),
            },
          }),
        ),
      now: '2026-10-15T00:00:00.000Z',
    })
    expect(result.status).toBe('offline')
    await expect(readFile(join(root, 'current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('해시 불일치와 이용권 제한은 정상 포인터를 바꾸지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-'))
    const manifest = snapshot()
    manifest.assets[0]!.content.value = '999'
    const result = await syncReferenceData({
      root,
      baseUrl: 'https://fixture.example',
      fetcher: async () => new Response(JSON.stringify({ data: { manifest } })),
      now: '2026-10-15T00:00:00.000Z',
    })
    expect(result.status).toBe('offline')
    await expect(readFile(join(root, 'current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('내용 해시가 맞아도 카탈로그 내부 참조가 다른 묶음은 전환하지 않는다', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reference-sync-invalid-ref-'))
    const original = snapshot()
    const content = {
      releaseId: 'other-release',
      releaseDocument: { releaseId: 'other-release' },
      modelCatalogDocument: { releaseId: 'other-release' },
      currentDataIds: { priceReleaseId: 'another-release' },
    }
    const body = {
      ...original,
      assets: [
        {
          ...original.assets[0]!,
          kind: 'catalog' as const,
          key: 'catalog',
          revisionId: 'expected-release',
          content,
          contentHash: referenceDataHash(content),
        },
      ],
    }
    const manifest = {
      ...body,
      contentHash: referenceDataHash(
        Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'contentHash')),
      ),
    }
    expect(
      (
        await syncReferenceData({
          root,
          baseUrl: 'https://fixture.example',
          fetcher: async () =>
            new Response(
              JSON.stringify({
                data: {
                  manifest,
                  rightsCheckedAt: '2026-10-15T00:00:00.000Z',
                  currentRights: Object.fromEntries(
                    manifest.assets.map((asset) => [asset.key, asset.rights]),
                  ),
                },
              }),
            ),
          now: '2026-10-15T00:00:00.000Z',
        })
      ).status,
    ).toBe('offline')
    await expect(readFile(join(root, 'current.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
