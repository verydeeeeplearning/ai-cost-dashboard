import { describe, expect, it, vi } from 'vitest'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
const path =
  '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise/tca-evaluations/00000000-0000-4000-8000-000000000301/export'
const response = () =>
  new Response('fixed,csv\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="tca.csv"',
    },
  })
describe('POST 파일의 명시 projection·인증·취소', () => {
  it('전체403을 제한 파일로 자동 변경하지 않는다', async () => {
    const fetcher = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ code: 'FORBIDDEN' }), { status: 403 })),
      client = new EnterprisePostFileClient({ getToken: async () => 'synthetic-session', fetcher })
    await expect(client.download(path, { projection: 'full' })).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[1].body).toBe('{"projection":"full"}')
  })
  it('401은 한 번 갱신하고 같은 지문·projection을 다시 보낸다', async () => {
    const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status: 401 }))
        .mockResolvedValueOnce(response()),
      getToken = vi
        .fn()
        .mockResolvedValueOnce('old-synthetic')
        .mockResolvedValueOnce('fresh-synthetic'),
      client = new EnterprisePostFileClient({ getToken, fetcher })
    expect(
      await client.download(path, {
        expectedFingerprint: 'a'.repeat(64),
        projection: 'restricted',
      }),
    ).toMatchObject({ fileName: 'tca.csv', content: 'fixed,csv\r\n' })
    expect(getToken.mock.calls[1]?.[0]).toEqual({ skipCache: true })
    expect(fetcher.mock.calls[0]?.[1].body).toBe(fetcher.mock.calls[1]?.[1].body)
  })
  it('다른 출처와 전용 export 밖의 경로는 토큰 조회 전에 거부한다', async () => {
    const getToken = vi.fn(),
      client = new EnterprisePostFileClient({ getToken })
    await expect(client.download('https://external.invalid' + path, {})).rejects.toThrow(TypeError)
    await expect(client.download('/api/me', {})).rejects.toThrow(TypeError)
    expect(getToken).not.toHaveBeenCalled()
  })
  it('취소한 응답과 파일 헤더 없는 성공은 파일로 처리하지 않는다', async () => {
    const abort = new AbortController(),
      fetcher = vi.fn(async () => {
        abort.abort()
        return response()
      }),
      client = new EnterprisePostFileClient({ getToken: async () => 'synthetic-session', fetcher })
    await expect(client.download(path, {}, abort.signal)).rejects.toThrow()
    await expect(
      new EnterprisePostFileClient({
        getToken: async () => 'synthetic-session',
        fetcher: async () => new Response('{}'),
      }).download(path, {}),
    ).rejects.toThrow('CSV')
  })
})
