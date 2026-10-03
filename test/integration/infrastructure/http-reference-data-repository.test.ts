import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import {
  HttpReferenceData,
  type JsonFetcher,
} from '@/infrastructure/reference-data/http-reference-data'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { priceRevisionInput } from '../../support/price-revision'

const WORKBOOK = workbookRelease.releaseId
const hasher = new Sha256Hasher()
const hashOf = (value: unknown) => hasher.sha256Hex(canonicalJson(value))

/** P2 응답이다. 발행 자료의 원문과 DB에 기록한 정규 해시를 함께 반환한다. */
async function releaseData(overrides: Record<string, unknown> = {}) {
  return {
    releaseId: WORKBOOK,
    scope: { kind: 'public' },
    releaseDocument: workbookRelease,
    modelCatalogDocument: workbookCatalog,
    manifest: { schemaVersion: 1 },
    contentHashes: {
      release: await hashOf(workbookRelease),
      catalog: await hashOf(workbookCatalog),
      manifest: await hashOf({ schemaVersion: 1 }),
    },
    ...overrides,
  }
}

/** 경로별 응답을 반환하고 호출 경로를 기록하는 시험용 조회 함수다. */
function fetcher(routes: Record<string, () => Promise<{ status: number; body: unknown }>>) {
  const calls: string[] = []
  const fetchJson: JsonFetcher = async (path) => {
    calls.push(path)
    const route = routes[path]
    if (route === undefined) return { status: 404, body: { code: 'RELEASE_NOT_FOUND' } }
    return route()
  }
  return { calls, fetchJson }
}
const ok = (body: unknown) => async () => ({ status: 200, body })
const bundled = () => ({
  referenceData: new JsonReferenceDataRepository([workbookRelease], WORKBOOK),
  catalogs: new JsonModelCatalogRepository({ [WORKBOOK]: async () => workbookCatalog }),
})
async function codeOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ApplicationError)
    return (error as ApplicationError).code
  }
  throw new Error('거부하지 않았다.')
}

describe('HTTP 기준정보 저장소(3-2)', () => {
  it('계산 자료 조회는 수집 가격을 요청하지 않고, 목록 가격의 일시 장애는 같은 발행으로 재시도한다', async () => {
    const manifest = { schemaVersion: 1, referenceRevisionIds: [] }
    const original = await releaseData()
    const data = await releaseData({
      manifest,
      contentHashes: { ...original.contentHashes, manifest: await hashOf(manifest) },
    })
    const document = { releaseId: WORKBOOK, scope: { kind: 'public' }, observations: [] }
    const prices = { ...document, contentHash: await hashOf(document) }
    let attempts = 0
    const repository = new HttpReferenceData({
      hasher,
      fetchJson: async (path) =>
        path.endsWith('/data')
          ? { status: 200, body: data }
          : ++attempts === 1
            ? { status: 503, body: {} }
            : { status: 200, body: prices },
    })
    await repository.getRelease(WORKBOOK)
    expect(attempts).toBe(0)
    expect(await codeOf(repository.getCatalog(WORKBOOK))).toBe('REFERENCE_DATA_UNAVAILABLE')
    expect((await repository.getCatalog(WORKBOOK)).priceObservations).toEqual([])
    expect(attempts).toBe(2)
  })
  it('기존 불변 원문과 별도로 수집 가격을 읽고 원문 해시·범위·발행 참조를 검사한다', async () => {
    const id = '00000000-0000-4000-8000-000000000779'
    const revision = priceRevisionInput({
      id,
      modelId: workbookCatalog.models[0]!.id,
      rate: '0.000002',
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
    })
    const { id: _id, contentHash: _hash, ...payload } = revision
    const price = { ...revision, contentHash: await hashOf(payload) }
    const document = {
      releaseId: WORKBOOK,
      scope: { kind: 'public' },
      observations: [{ price, evidence: [] }],
    }
    const prices = { ...document, contentHash: await hashOf(document) }
    const manifest = { schemaVersion: 1, referenceRevisionIds: [id] }
    const original = await releaseData()
    const data = await releaseData({
      manifest,
      contentHashes: { ...original.contentHashes, manifest: await hashOf(manifest) },
    })
    const repo = (body: unknown) =>
      new HttpReferenceData({
        fetchJson: fetcher({
          [`/api/catalog/releases/${WORKBOOK}/data`]: ok(data),
          [`/api/catalog/releases/${WORKBOOK}/prices`]: ok(body),
        }).fetchJson,
        hasher,
      })
    const catalog = await repo(prices).getCatalog(WORKBOOK)
    expect(catalog.priceObservations?.[0]?.price).toMatchObject({
      id,
      rate: '0.000002',
      effectiveDateStatus: 'unknown',
    })
    const modified = {
      ...document,
      observations: [{ price: { ...price, rate: '999' }, evidence: [] }],
    }
    const foreign = { ...document, scope: { kind: 'organization', organizationId: 'other' } }
    for (const body of [
      { ...prices, contentHash: 'f'.repeat(64) },
      { ...modified, contentHash: await hashOf(modified) },
      { ...foreign, contentHash: await hashOf(foreign) },
    ])
      expect(await codeOf(repo(body).getCatalog(WORKBOOK))).toBe('REFERENCE_DATA_INVALID')
  })
  it('발행 대응의 외부 ID는 표시 자료로 읽고 다른 모델 ID나 잘못된 형식은 거부한다', async () => {
    const modelAliases = [
      { modelId: workbookCatalog.models[0]!.id, providerModelId: 'provider/new-model-preview' },
    ]
    const manifest = { schemaVersion: 2, modelRevisionIds: [] }
    const original = await releaseData()
    const body = await releaseData({
      modelAliases,
      modelRevisions: [],
      manifest,
      contentHashes: {
        ...original.contentHashes,
        manifest: await hashOf(manifest),
        modelAliases: await hashOf(modelAliases),
        modelRevisions: await hashOf([]),
      },
    })
    const repository = (data: unknown) =>
      new HttpReferenceData({
        fetchJson: fetcher({ [`/api/catalog/releases/${WORKBOOK}/data`]: ok(data) }).fetchJson,
        hasher,
      })
    expect((await repository(body).getCatalog(WORKBOOK)).modelAliases).toEqual(modelAliases)
    for (const invalid of [
      [{ modelId: 'outside', providerModelId: 'x' }],
      [{ modelId: modelAliases[0]!.modelId, providerModelId: 1 }],
      [{ modelId: modelAliases[0]!.modelId, providerModelId: 'unapproved/external-id' }],
    ])
      expect(
        await codeOf(repository({ ...body, modelAliases: invalid }).getCatalog(WORKBOOK)),
      ).toBe('REFERENCE_DATA_INVALID')
    expect(
      await codeOf(repository({ ...body, manifest: { schemaVersion: 1 } }).getCatalog(WORKBOOK)),
    ).toBe('REFERENCE_DATA_INVALID')
    expect(
      await codeOf(
        repository({
          ...body,
          contentHashes: { ...body.contentHashes, modelAliases: undefined },
        }).getCatalog(WORKBOOK),
      ),
    ).toBe('REFERENCE_DATA_INVALID')
  })
  it('모델 개정 표시는 manifest의 ID와 payload 해시가 모두 맞을 때만 읽는다', async () => {
    const modelRevisionId = '00000000-0000-4000-8000-000000000777'
    const modelRevisions = [{ modelId: workbookCatalog.models[0]!.id, modelRevisionId }]
    const manifest = { schemaVersion: 2, modelRevisionIds: [modelRevisionId] }
    const original = await releaseData()
    const body = await releaseData({
      manifest,
      modelAliases: [],
      modelRevisions,
      contentHashes: {
        ...original.contentHashes,
        manifest: await hashOf(manifest),
        modelAliases: await hashOf([]),
        modelRevisions: await hashOf(modelRevisions),
      },
    })
    const repository = (data: unknown) =>
      new HttpReferenceData({
        fetchJson: fetcher({ [`/api/catalog/releases/${WORKBOOK}/data`]: ok(data) }).fetchJson,
        hasher,
      })
    const release = await repository(body).getRelease(WORKBOOK)
    expect(release.modelRevisions).toEqual(modelRevisions)
    expect(Object.isFrozen(release.modelRevisions)).toBe(true)
    expect(Object.isFrozen(release.modelRevisions![0])).toBe(true)
    for (const invalid of [
      { ...body, modelRevisions: [] },
      {
        ...body,
        modelRevisions: [
          { ...modelRevisions[0]!, modelRevisionId: '00000000-0000-4000-8000-000000000778' },
        ],
      },
      { ...body, contentHashes: { ...body.contentHashes, modelRevisions: 'f'.repeat(64) } },
    ])
      expect(await codeOf(repository(invalid).getRelease(WORKBOOK))).toBe('REFERENCE_DATA_INVALID')
  })

  it('P2의 원문을 검증해 번들과 같은 릴리스·모델 목록을 만들고, 같은 버전은 한 번만 조회한다', async () => {
    // Arrange
    const { calls, fetchJson } = fetcher({
      [`/api/catalog/releases/${WORKBOOK}/data`]: ok(await releaseData()),
    })
    const repository = new HttpReferenceData({ fetchJson, hasher })

    // Act
    const release = await repository.getRelease(WORKBOOK)
    await repository.getRelease(WORKBOOK)
    const catalog = await repository.getCatalog(WORKBOOK)

    // Assert
    expect(release).toEqual(await bundled().referenceData.getRelease(WORKBOOK))
    expect(catalog).toEqual(await bundled().catalogs.getCatalog(WORKBOOK))
    expect(calls).toEqual([`/api/catalog/releases/${WORKBOOK}/data`])
  })

  it('원문 해시나 릴리스 ID가 응답 기록과 다르면 REFERENCE_DATA_INVALID로 거부한다', async () => {
    // Arrange
    const tampered = await releaseData({
      contentHashes: { ...(await releaseData()).contentHashes, release: 'f'.repeat(64) },
    })
    const other = await releaseData({ releaseId: 'pub-20260930-other' })
    const repository = (body: unknown) =>
      new HttpReferenceData({
        fetchJson: fetcher({ [`/api/catalog/releases/${WORKBOOK}/data`]: ok(body) }).fetchJson,
        hasher,
      })

    // Act and Assert
    expect(await codeOf(repository(tampered).getRelease(WORKBOOK))).toBe('REFERENCE_DATA_INVALID')
    expect(await codeOf(repository(other).getRelease(WORKBOOK))).toBe('REFERENCE_DATA_INVALID')
  })

  it('없는 버전은 RELEASE_NOT_FOUND이고, 조회 장애에는 같은 ID의 번들만 대체한다', async () => {
    // Arrange
    const failing = async () => ({ status: 503, body: { code: 'STORAGE_UNAVAILABLE' } })
    const { fetchJson } = fetcher({
      [`/api/catalog/releases/${WORKBOOK}/data`]: failing,
      '/api/catalog/releases/pub-20260930-p1/data': failing,
    })
    const repository = new HttpReferenceData({ fetchJson, hasher, fallback: bundled() })

    // Act and Assert
    expect(await codeOf(repository.getRelease('pub-20990101-missing'))).toBe('RELEASE_NOT_FOUND')
    expect((await repository.getRelease(WORKBOOK)).releaseId).toBe(WORKBOOK)
    expect(await codeOf(repository.getRelease('pub-20260930-p1'))).toBe(
      'REFERENCE_DATA_UNAVAILABLE',
    )
  })

  it('계산은 명시한 버전만 읽고, 계산 도중 현재 버전(current)을 다시 조회하지 않는다', async () => {
    // Arrange
    const { calls, fetchJson } = fetcher({
      [`/api/catalog/releases/${WORKBOOK}/data`]: ok(await releaseData()),
      '/api/catalog/current': ok({ releaseId: WORKBOOK }),
    })
    const repository = new HttpReferenceData({ fetchJson, hasher })
    const calculate = (referenceData: HttpReferenceData | JsonReferenceDataRepository) =>
      new CalculateScenario({
        referenceData,
        hasher,
        benchmarks: { get: async () => null } as never,
        candidates: { get: async () => null } as never,
      }).execute(PARITY_SCENARIOS[0]![1])

    // Act
    const viaHttp = await calculate(repository)
    const viaBundle = await calculate(bundled().referenceData)

    // Assert
    expect(canonicalJson(viaHttp)).toBe(canonicalJson(viaBundle))
    expect(calls).not.toContain('/api/catalog/current')
    expect(await repository.getDefaultReleaseId()).toBe(WORKBOOK)
    expect(calls.filter((path) => path === '/api/catalog/current')).toHaveLength(1)
  })

  it('파싱한 버전은 최대 개수까지만 보관하고, 오래된 버전은 다시 조회한다', async () => {
    // Arrange
    const other = 'pub-20260930-p1'
    const { calls, fetchJson } = fetcher({
      [`/api/catalog/releases/${WORKBOOK}/data`]: ok(await releaseData()),
      [`/api/catalog/releases/${other}/data`]: ok(
        await releaseData({
          releaseId: other,
          releaseDocument: { ...workbookRelease, releaseId: other },
          contentHashes: {
            ...(await releaseData()).contentHashes,
            release: await hashOf({ ...workbookRelease, releaseId: other }),
          },
        }),
      ),
    })
    const repository = new HttpReferenceData({ fetchJson, hasher, maxEntries: 1 })

    // Act
    await repository.getRelease(WORKBOOK)
    await repository.getRelease(other)
    await repository.getRelease(WORKBOOK)

    // Assert
    expect(calls).toHaveLength(3)
  })

  it('버전 목록은 철회한 버전과 대체 버전을 함께 조회한다(3-3)', async () => {
    // Arrange
    const { calls, fetchJson } = fetcher({
      '/api/catalog/releases?limit=100&includeWithdrawn=true': ok({
        items: [
          {
            releaseId: 'p2',
            title: '9월 가격',
            publishedAt: '2026-09-30T00:00:00Z',
            withdrawal: null,
          },
          {
            releaseId: 'p1',
            title: '8월 가격',
            publishedAt: '2026-08-31T00:00:00Z',
            withdrawal: { reason: '오류', withdrawnAt: '2026-09-30', replacementReleaseId: 'p2' },
          },
        ],
      }),
    })

    // Act
    const releases = await new HttpReferenceData({ fetchJson, hasher }).listReleases()

    // Assert
    expect(releases).toEqual([
      { releaseId: 'p2', title: '9월 가격', priceAsOf: '2026-09-30' },
      {
        releaseId: 'p1',
        title: '8월 가격',
        priceAsOf: '2026-08-31',
        withdrawal: { replacementReleaseId: 'p2' },
      },
    ])
    expect(calls).toEqual(['/api/catalog/releases?limit=100&includeWithdrawn=true'])
  })

  it('조직 문맥이 있으면 공개 자료에 없는 버전을 같은 조직의 계약 자료(P15)에서 읽는다', async () => {
    // Arrange
    const contract = 'pub-20260930-c1'
    const organizationId = '00000000-0000-4000-8000-000000000201'
    const document = { ...workbookRelease, releaseId: contract }
    const { calls, fetchJson } = fetcher({
      [`/api/organizations/${organizationId}/contracts/${contract}/data`]: ok(
        await releaseData({
          releaseId: contract,
          scope: { kind: 'organization', organizationId },
          releaseDocument: document,
          contentHashes: {
            ...(await releaseData()).contentHashes,
            release: await hashOf(document),
          },
        }),
      ),
    })
    const repository = new HttpReferenceData({
      fetchJson,
      hasher,
      organizationId: () => organizationId,
    })

    // Act
    const release = await repository.getRelease(contract)

    // Assert
    expect(release.releaseId).toBe(contract)
    expect(calls).toEqual([
      `/api/catalog/releases/${contract}/data`,
      `/api/organizations/${organizationId}/contracts/${contract}/data`,
    ])
  })
})
