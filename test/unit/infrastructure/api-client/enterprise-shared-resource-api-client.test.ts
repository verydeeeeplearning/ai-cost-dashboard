import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseSharedResourceApiClient } from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
const id = '00000000-0000-4000-8000-000000000201',
  scope = { organizationId: id, dataMode: 'demo' as const }
describe('공유 원장 typed HTTP client', () => {
  it('미리보기는 고정 선택만, 저장은 같은 선택·preview 지문·멱등 키를 전송한다', async () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request').mockResolvedValue({}),
      client = new EnterpriseSharedResourceApiClient(api),
      signal = new AbortController().signal
    const selected = { allocationRevisionId: id, boundaryRevisionId: id }
    await client.preview(scope, selected, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/shared-resource-ledgers/preview`,
      { method: 'POST', body: { dataMode: 'demo', ...selected }, signal },
    )
    await client.save(scope, { ...selected, previewFingerprint: 'a'.repeat(64) }, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/shared-resource-ledgers`,
      {
        method: 'POST',
        body: { dataMode: 'demo', ...selected, previewFingerprint: 'a'.repeat(64) },
        idempotencyKey: id,
        signal,
      },
    )
    await client.read({ ...scope, dataMode: 'customer' }, id, signal)
    expect(request).toHaveBeenLastCalledWith(
      `/api/organizations/${id}/enterprise/shared-resource-ledgers/${id}?dataMode=customer`,
      { signal },
    )
  })
  it('잘못된 ID·키·지문은 전송 전에 거부한다', () => {
    const api = new PlatformApiClient({ getToken: async () => null }),
      request = vi.spyOn(api, 'request'),
      client = new EnterpriseSharedResourceApiClient(api)
    expect(() =>
      client.preview(scope, { allocationRevisionId: '10 KRW', boundaryRevisionId: id }),
    ).toThrow()
    expect(() =>
      client.save(
        scope,
        { allocationRevisionId: id, boundaryRevisionId: id, previewFingerprint: 'invalid' },
        id,
      ),
    ).toThrow()
    expect(() => client.read(scope, 'not-uuid')).toThrow()
    expect(request).not.toHaveBeenCalled()
  })
})
