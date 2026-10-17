import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createPublicReferenceFetcher,
  createPublicAnalysisServices,
} from '@/app/enterprise/public-analysis-services'
afterEach(() => vi.unstubAllGlobals())

describe('Enterprise 공개 분석 조회 경계', () => {
  it.each([
    '/api/organizations/other/model-performance/current',
    '/api/enterprise/private',
    '/api/private',
    '/api/catalog/../organizations/other',
    '/api/catalog/releases/%2e%2e/data',
    '/api/model-performance/snapshots/a%2F..%2Fprivate',
    '//example.test/api/catalog/current',
    '/api/catalog/current?organizationId=other',
    '/api/catalog/current/',
  ])('허용한 공개 경로 밖의 조회를 거부한다: %s', async (path) => {
    const fetcher = vi.fn(async () => ({ status: 200, body: null }))
    await expect(createPublicReferenceFetcher(fetcher)(path)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })
  it.each([
    '/api/catalog/current',
    '/api/catalog/releases?limit=100&includeWithdrawn=true',
    '/api/catalog/releases/public-2026/data',
    '/api/catalog/releases/public-2026/prices',
    '/api/benchmarks/snapshots/inferencex-2026-09-29',
    '/api/gpu-prices/gpu-2026-10',
    '/api/model-performance/current',
    '/api/model-performance/snapshots/epoch-2026-09-30',
    '/api/model-performance/snapshots/epoch-2026-09-30/status',
  ])('기존 공개 자료 조회 경로를 유지한다: %s', async (path) => {
    const fetcher = vi.fn(async () => ({ status: 200, body: { scope: { kind: 'public' } } }))
    await expect(createPublicReferenceFetcher(fetcher)(path)).resolves.toMatchObject({
      status: 200,
    })
    expect(fetcher).toHaveBeenCalledWith(path)
  })
  it('공개 HTTP 조회에는 로그인 자격 증명을 보내지 않는다', async () => {
    const fetcher = vi.fn(async () => ({
      status: 200,
      json: async () => ({ scope: { kind: 'public' }, heads: [] }),
    }))
    vi.stubGlobal('fetch', fetcher)
    await createPublicAnalysisServices(undefined, 'http').readSource('epoch')
    expect(fetcher).toHaveBeenCalledWith(
      '/api/model-performance/current',
      expect.objectContaining({ credentials: 'omit' }),
    )
  })
  it('다른 조직의 조회 주소와 비공개 성능 원문을 읽지 않는다', async () => {
    const fetcher = vi.fn(async () => ({
      status: 200,
      body: { scope: { kind: 'organization', organizationId: 'other' } },
    }))
    const read = createPublicReferenceFetcher(fetcher)
    await expect(read('/api/organizations/other/model-performance/current')).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
    await expect(read('/api/model-performance/snapshots/private/status')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('공개 발행 AA가 없으면 Epoch를 AA로 대체하지 않는다', async () => {
    const services = createPublicAnalysisServices(async () => ({
      status: 200,
      body: { scope: { kind: 'public' }, heads: [] },
    }))
    await expect(services.readSource('artificial-analysis')).rejects.toThrow('발행')
    const source = await services.readSource('epoch')
    expect(source.snapshotId).toBe('epoch-2026-10-15')
  })
  it('발행 원천의 연결 유형에 맞는 공개 스냅숏을 선택한다', async () => {
    const services = createPublicAnalysisServices(
      async () => ({
        status: 200,
        body: {
          scope: { kind: 'public' },
          heads: [
            {
              sourceId: 'public-aa',
              connectorType: 'artificial-analysis-free',
              snapshotId: 'mperf-aa-snapshot',
            },
          ],
        },
      }),
      'http',
    )
    const source = await services.readSource('artificial-analysis')
    expect(source.snapshotId).toBe('mperf-aa-snapshot')
  })
  it('번들 환경은 성능 발행 API 없이 실제 Epoch 자료와 AA 미발행 상태를 반환한다', async () => {
    const fetcher = vi.fn(async () => ({ status: 500, body: null }))
    const services = createPublicAnalysisServices(fetcher, 'bundled')
    expect((await services.readSource('epoch')).snapshotId).toBe('epoch-2026-10-15')
    await expect(services.readSource('artificial-analysis')).rejects.toThrow('공개 발행 자료')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
