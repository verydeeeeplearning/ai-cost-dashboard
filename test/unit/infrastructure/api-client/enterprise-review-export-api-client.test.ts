import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { EnterpriseReviewExportApiClient } from '@/infrastructure/api-client/enterprise-review-export-api-client'
const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const bytes = new Uint8Array([37, 80, 68, 70, 45, 255, 0, 128, 10])
const receipt = {
  ...scope,
  id: '00000000-0000-4000-8000-000000000301',
  artifactFormat: 'pdf',
  contentHash: createHash('sha256').update(bytes).digest('hex'),
  projectionHash: 'b'.repeat(64),
  fixed: { fingerprint: 'a'.repeat(64) },
  outputPolicy: { version: 'enterprise-review-output/1', projection: 'full' },
} as EnterpriseReviewExportReceipt
function response(change: Record<string, string> = {}) {
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="enterprise-review-${receipt.id}.pdf"`,
      'X-Content-Hash': receipt.contentHash,
      'X-Fixed-Fingerprint': receipt.fixed.fingerprint,
      'X-Projection-Hash': receipt.projectionHash,
      'X-Output-Policy': 'enterprise-review-output/1-full',
      ...change,
    },
  })
}
describe('저장 출력 bytes와 receipt 대사', () => {
  it('PDF 비 UTF-8 bytes와 원본 hash를 보존한다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response()),
      client = new EnterpriseReviewExportApiClient({ getToken: async () => 'synthetic', fetcher })
    const file = await client.download(scope, receipt)
    expect(file.bytes).toEqual(bytes)
    expect(file.contentHash).toBe(receipt.contentHash)
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      cache: 'no-store',
      credentials: 'same-origin',
    })
  })
  it('브라우저 fetch를 adapter this에 바인딩하지 않는다', async () => {
    const fetcher = function (this: unknown) {
      expect(this).toBeUndefined()
      return Promise.resolve(response())
    } as typeof fetch
    await new EnterpriseReviewExportApiClient({
      getToken: async () => 'synthetic',
      fetcher,
    }).download(scope, receipt)
  })
  it('401 한 번만 새 토큰으로 같은 receipt를 조회한다', async () => {
    const getToken = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('fresh')
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(response())
    await new EnterpriseReviewExportApiClient({ getToken, fetcher }).download(scope, receipt)
    expect(getToken.mock.calls[1]?.[0]).toEqual({ skipCache: true })
    expect(fetcher.mock.calls[0]?.[0]).toBe(fetcher.mock.calls[1]?.[0])
    expect(fetcher.mock.calls[1]?.[1].headers.Authorization).toBe('Bearer fresh')
  })
  it('전체403을 제한 출력으로 자동 재시도하지 않는다', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'FORBIDDEN' }), { status: 403 }))
    await expect(
      new EnterpriseReviewExportApiClient({ getToken: async () => 'synthetic', fetcher }).download(
        scope,
        receipt,
      ),
    ).rejects.toMatchObject({ status: 403 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it.each(['X-Content-Hash', 'X-Fixed-Fingerprint', 'X-Projection-Hash', 'X-Output-Policy'])(
    '%s 불일치를 파일로 반환하지 않는다',
    async (header) => {
      await expect(
        new EnterpriseReviewExportApiClient({
          getToken: async () => 'synthetic',
          fetcher: async () => response({ [header]: 'wrong' }),
        }).download(scope, receipt),
      ).rejects.toThrow('대사')
    },
  )
  it('헤더가 맞아도 변조 bytes를 거부한다', async () => {
    const r = response()
    const headers = r.headers
    await expect(
      new EnterpriseReviewExportApiClient({
        getToken: async () => 'synthetic',
        fetcher: async () => new Response('changed', { headers }),
      }).download(scope, receipt),
    ).rejects.toThrow('대사')
  })
  it('다른 조직과 취소는 토큰 조회 전에 거부한다', async () => {
    const getToken = vi.fn(),
      client = new EnterpriseReviewExportApiClient({ getToken })
    await expect(
      client.download({ ...scope, organizationId: 'external/../../' }, receipt),
    ).rejects.toThrow(TypeError)
    const abort = new AbortController()
    abort.abort()
    await expect(client.download(scope, receipt, abort.signal)).rejects.toThrow()
    expect(getToken).not.toHaveBeenCalled()
  })
})
