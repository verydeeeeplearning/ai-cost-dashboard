import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import type { EnterpriseReviewShare } from '@/application/enterprise/ports/enterprise-review-share'
import { EnterpriseReviewShareApiClient } from '@/infrastructure/api-client/enterprise-review-share-api-client'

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
const share = {
  ...scope,
  id: '00000000-0000-4000-8000-000000000401',
  exportId: receipt.id,
  revokedAt: null,
} as EnterpriseReviewShare
const base = `/api/organizations/${scope.organizationId}/enterprise/review-shares`
function fileResponse(content: Uint8Array<ArrayBuffer> = bytes) {
  return new Response(content, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="enterprise-review-${receipt.id}.pdf"`,
      'X-Content-Hash': receipt.contentHash,
      'X-Fixed-Fingerprint': receipt.fixed.fingerprint,
      'X-Projection-Hash': receipt.projectionHash,
      'X-Output-Policy': 'enterprise-review-output/1-full',
    },
  })
}
describe('현재 인증으로만 조회하는 로컬 공유 adapter', () => {
  it('생성·조회·취소를 별도 명령으로 전송하며 조회는 write를 만들지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async (path) =>
      Response.json(String(path).includes('?') ? { share, receipt } : share),
    )
    const api = new EnterpriseReviewShareApiClient({ getToken: async () => 'synthetic', fetcher })
    const logicalCommandId = '00000000-0000-4000-8000-000000000501'
    await api.create(
      scope,
      { logicalCommandId, exportId: receipt.id, expectedContentHash: receipt.contentHash },
      'create-key',
    )
    await api.read(scope, share.id)
    await api.revoke(scope, share.id, logicalCommandId, 'revoke-key')
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      base,
      `${base}/${share.id}?dataMode=demo`,
      `${base}/${share.id}/revoke`,
    ])
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'Idempotency-Key': 'create-key' },
    })
    expect(JSON.parse(fetcher.mock.calls[0]?.[1]?.body as string)).toEqual({
      dataMode: 'demo',
      logicalCommandId,
      exportId: receipt.id,
      expectedContentHash: receipt.contentHash,
    })
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({ method: 'GET' })
    expect(fetcher.mock.calls[1]?.[1]?.body).toBeUndefined()
    expect(fetcher.mock.calls[2]?.[1]).toMatchObject({
      headers: { 'Idempotency-Key': 'revoke-key' },
    })
  })
  it('공유 경로로 원본 PDF bytes·hash를 확인하며 receipt 직접 경로로 우회하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => fileResponse())
    const api = new EnterpriseReviewShareApiClient({ getToken: async () => 'synthetic', fetcher })
    expect((await api.download(scope, { share, receipt })).bytes).toEqual(bytes)
    expect(fetcher.mock.calls[0]?.[0]).toBe(`${base}/${share.id}/download?dataMode=demo`)
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      cache: 'no-store',
      credentials: 'same-origin',
    })
  })
  it('취소된 참조·다른 파일·다른 조직은 토큰 조회 전에 거부한다', async () => {
    const getToken = vi.fn()
    const api = new EnterpriseReviewShareApiClient({ getToken })
    await expect(
      api.download(scope, {
        share: { ...share, revokedAt: '2026-11-01T00:00:00Z' },
        receipt: null,
      }),
    ).rejects.toThrow()
    await expect(
      api.download(scope, { share: { ...share, exportId: share.id }, receipt }),
    ).rejects.toThrow()
    await expect(
      api.download({ ...scope, organizationId: share.id }, { share, receipt }),
    ).rejects.toThrow()
    await expect(api.read({ ...scope, organizationId: '../external' }, share.id)).rejects.toThrow()
    expect(getToken).not.toHaveBeenCalled()
  })
  it('현재 권리403은 제한 출력이나 receipt 경로로 재시도하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'FORBIDDEN' }, { status: 403 }),
    )
    const api = new EnterpriseReviewShareApiClient({ getToken: async () => 'synthetic', fetcher })
    await expect(api.download(scope, { share, receipt })).rejects.toMatchObject({ status: 403 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('공유 응답 헤더가 같아도 변조된 원본 bytes를 반환하지 않는다', async () => {
    const api = new EnterpriseReviewShareApiClient({
      getToken: async () => 'synthetic',
      fetcher: async () => fileResponse(new Uint8Array([1, 2, 3])),
    })
    await expect(api.download(scope, { share, receipt })).rejects.toThrow('대사')
  })
})
