import { describe, expect, it, vi } from 'vitest'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

const ok = (body: unknown) => Response.json(body)
const failure = (code: string, status: number) =>
  Response.json(
    { code, message: `${code} 오류다.`, retryable: false, requestId: 'request-1' },
    { status },
  )

describe('플랫폼 API 클라이언트', () => {
  it('조직 전환으로 취소한 요청은 토큰 갱신 뒤 다시 보내지 않는다', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn().mockResolvedValue(failure('UNAUTHENTICATED', 401))
    const getToken = vi
      .fn()
      .mockResolvedValueOnce('old-token')
      .mockImplementationOnce(async () => {
        controller.abort()
        return 'new-token'
      })
    const client = new PlatformApiClient({ getToken, fetcher })
    await expect(
      client.request('/api/organizations', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[1].signal).toBe(controller.signal)
  })

  it('다운로드 시작 전에 취소하면 보호 요청을 보내지 않는다', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetcher = vi.fn()
    const client = new PlatformApiClient({ getToken: async () => 'token', fetcher })
    await expect(
      client.download('/api/projects/project/actuals?format=csv', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('파일도 같은 인증을 사용하고 JSON 오류와 첨부가 없는 성공은 다운로드하지 않는다', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('값\r\n1', {
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition': 'attachment; filename="actuals.csv"',
          },
        }),
      )
      .mockResolvedValueOnce(failure('ACTUALS_DATA_CHANGED', 409))
      .mockResolvedValueOnce(ok({ dataFingerprint: 'new-value' }))
    const client = new PlatformApiClient({ getToken: async () => 'session-token', fetcher })
    expect(await client.download('/api/projects/project/actuals?format=csv')).toEqual({
      fileName: 'actuals.csv',
      mimeType: 'text/csv',
      content: '값\r\n1',
    })
    expect(fetcher.mock.calls[0]?.[1].headers).toMatchObject({
      Authorization: 'Bearer session-token',
    })
    await expect(client.download('/api/projects/project/actuals?format=csv')).rejects.toMatchObject(
      { code: 'ACTUALS_DATA_CHANGED', status: 409 },
    )
    await expect(client.download('/api/projects/project/actuals')).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
    })
  })
  it('브라우저 fetch를 클라이언트 객체의 메서드로 호출하지 않는다', async () => {
    vi.stubGlobal('fetch', function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Illegal invocation')
      }
      return Promise.resolve(ok({ provisioned: true }))
    })
    try {
      const client = new PlatformApiClient({ getToken: async () => 'session-token' })
      expect(await client.request('/api/me')).toEqual({ provisioned: true })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('공개 기준정보 API에는 세션 토큰을 요청하거나 보내지 않는다', async () => {
    const getToken = vi.fn()
    const fetcher = vi.fn().mockResolvedValue(ok({ items: [] }))
    const client = new PlatformApiClient({ getToken, fetcher })
    expect(await client.request('/api/catalog/models?releaseId=latest')).toEqual({ items: [] })
    expect(getToken).not.toHaveBeenCalled()
    const options = fetcher.mock.calls[0]?.[1] as RequestInit
    expect(options.headers).not.toHaveProperty('Authorization')
  })

  it('가격 관리·근거·감사·철회 API에는 /api/catalog 경로여도 세션 토큰을 보낸다', async () => {
    // Arrange
    const getToken = vi.fn().mockResolvedValue('session-token')
    const fetcher = vi.fn().mockImplementation(async () => ok({}))
    const client = new PlatformApiClient({ getToken, fetcher, createKey: () => 'key-1' })

    // Act
    for (const path of [
      '/api/catalog/change-sets?scope=public',
      '/api/catalog/audit?scope=public',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000701/summary',
    ])
      await client.request(path)
    await client.request('/api/catalog/change-sets', { method: 'POST', body: {} })
    await client.request('/api/catalog/releases/pub-20260930-abc/withdraw', {
      method: 'POST',
      body: {},
    })

    // 공개 조회 경로라도 쓰기 요청이면 토큰을 보낸다.
    await client.request('/api/catalog/releases', { method: 'POST', body: {} })

    // Assert
    expect(fetcher).toHaveBeenCalledTimes(6)
    for (const [, options] of fetcher.mock.calls)
      expect((options as RequestInit).headers).toMatchObject({
        Authorization: 'Bearer session-token',
      })
  })

  it('보호 API에 Bearer 토큰을 보내고, 401이면 새 토큰으로 한 번 재시도한다', async () => {
    const getToken = vi.fn().mockResolvedValueOnce('old-token').mockResolvedValueOnce('new-token')
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(failure('UNAUTHENTICATED', 401))
      .mockResolvedValueOnce(ok({ items: [] }))
    const client = new PlatformApiClient({ getToken, fetcher })
    expect(await client.request('/api/organizations')).toEqual({ items: [] })
    expect(getToken).toHaveBeenNthCalledWith(2, { skipCache: true })
    expect((fetcher.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer old-token',
    })
    expect((fetcher.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer new-token',
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('등록 전 오류이면, POST /api/me로 계정을 준비하고 같은 멱등 키로 다시 요청한다', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(failure('ACCOUNT_NOT_READY', 409))
      .mockResolvedValueOnce(ok({ created: true, organizations: [] }))
      .mockResolvedValueOnce(ok({ id: 'new-invitation' }))
    const client = new PlatformApiClient({
      getToken: vi.fn().mockResolvedValue('session-token'),
      fetcher,
      createKey: () => 'key_12345678',
    })
    expect(
      await client.request('/api/organizations/one/invitations', {
        method: 'POST',
        body: { email: 'guest@example.com', roles: ['viewer'] },
      }),
    ).toEqual({ id: 'new-invitation' })
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
      '/api/organizations/one/invitations',
      '/api/me',
      '/api/organizations/one/invitations',
    ])
    const first = fetcher.mock.calls[0]?.[1] as RequestInit
    const bootstrap = fetcher.mock.calls[1]?.[1] as RequestInit
    const retried = fetcher.mock.calls[2]?.[1] as RequestInit
    expect(first.headers).toMatchObject({ 'Idempotency-Key': 'key_12345678' })
    expect(retried.headers).toMatchObject({ 'Idempotency-Key': 'key_12345678' })
    expect(bootstrap.headers).not.toHaveProperty('Idempotency-Key')
  })

  it('서로 다른 변경 동작은 다른 멱등 키를 만들고, POST /api/me는 키를 보내지 않는다', async () => {
    const createKey = vi
      .fn()
      .mockReturnValueOnce('key_12345678')
      .mockReturnValueOnce('key_87654321')
    const fetcher = vi.fn().mockResolvedValue(ok({ ok: true }))
    const client = new PlatformApiClient({
      getToken: vi.fn().mockResolvedValue('session-token'),
      fetcher,
      createKey,
    })
    await client.request('/api/organizations/one', { method: 'PATCH', body: { name: '새 조직' } })
    await client.request('/api/organizations/two', { method: 'PATCH', body: { name: '다른 조직' } })
    await client.request('/api/me', { method: 'POST', body: {} })
    expect(createKey).toHaveBeenCalledTimes(2)
    expect((fetcher.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({
      'Idempotency-Key': 'key_12345678',
    })
    expect((fetcher.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      'Idempotency-Key': 'key_87654321',
    })
    expect((fetcher.mock.calls[2]?.[1] as RequestInit).headers).not.toHaveProperty(
      'Idempotency-Key',
    )
  })

  it('오류 응답의 코드, 문구, 요청 ID를 화면에 전달한다', async () => {
    const client = new PlatformApiClient({
      getToken: vi.fn().mockResolvedValue('session-token'),
      fetcher: vi.fn().mockResolvedValue(failure('FORBIDDEN', 403)),
    })
    await expect(client.request('/api/organizations')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
      message: 'FORBIDDEN 오류다.',
      requestId: 'request-1',
    })
  })

  it('외부 주소를 거부해 세션 토큰을 보내지 않는다', async () => {
    const getToken = vi.fn()
    const fetcher = vi.fn()
    const client = new PlatformApiClient({ getToken, fetcher })
    await expect(client.request('https://other.example/api/organizations')).rejects.toThrow(
      '같은 사이트의 /api/ 경로',
    )
    expect(getToken).not.toHaveBeenCalled()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('401이 다시 발생하면, 두 번째 재시도 없이 오류를 반환한다', async () => {
    const getToken = vi.fn().mockResolvedValueOnce('old-token').mockResolvedValueOnce('new-token')
    const fetcher = vi.fn().mockImplementation(async () => failure('UNAUTHENTICATED', 401))
    const client = new PlatformApiClient({ getToken, fetcher })
    await expect(client.request('/api/organizations')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      status: 401,
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(getToken).toHaveBeenCalledTimes(2)
  })
})
