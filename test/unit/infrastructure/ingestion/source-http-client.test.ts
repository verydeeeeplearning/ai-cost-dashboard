import { describe, expect, it, vi } from 'vitest'
import {
  LosslessNumber,
  parseLosslessJson,
  SOURCE_MAX_RESPONSE_BYTES,
  SOURCE_REQUEST_TIMEOUT_MS,
  SourceHttpClient,
  SourceHttpError,
  type AddressLookup,
  type FetchLike,
  type SourceEndpoint,
} from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

const KEY = 'sk-test-secret-value-0123456789'
const ENDPOINT: SourceEndpoint = {
  origin: 'https://prices.example.com',
  pathPrefixes: ['/api/retail/prices'],
  credential: { header: 'authorization', scheme: 'Bearer', envVar: 'EXAMPLE_PRICES_KEY' },
}
const PUBLIC_ADDRESS: AddressLookup = async () => ['20.50.2.1']
const URL_OK = 'https://prices.example.com/api/retail/prices?$filter=serviceName%20eq%20%27GPU%27'

function client(
  fetch: FetchLike,
  options: Partial<ConstructorParameters<typeof SourceHttpClient>[1]> = {},
) {
  return new SourceHttpClient(ENDPOINT, {
    fetch,
    lookup: PUBLIC_ADDRESS,
    env: { EXAMPLE_PRICES_KEY: KEY },
    now: () => new Date('2026-09-30T00:00:00.000Z'),
    ...options,
  })
}

async function failure(promise: Promise<unknown>): Promise<SourceHttpError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(SourceHttpError)
  return error as SourceHttpError
}

function json(body: string, init: ResponseInit = {}) {
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

describe('등록 출처의 주소 검사(2C 4-1)', () => {
  it.each([
    ['다른 origin', 'https://evil.example.net/api/retail/prices'],
    ['하위 도메인', 'https://a.prices.example.com/api/retail/prices'],
    ['http', 'http://prices.example.com/api/retail/prices'],
    ['다른 포트', 'https://prices.example.com:8443/api/retail/prices'],
    ['등록하지 않은 경로', 'https://prices.example.com/admin'],
    ['경로 접두어만 같은 이름', 'https://prices.example.com/api/retail/prices-internal'],
    ['상위 경로 이동', 'https://prices.example.com/api/retail/prices/../../admin'],
    ['사용자 정보', 'https://user:pass@prices.example.com/api/retail/prices'],
    ['IPv4 주소', 'https://20.50.2.1/api/retail/prices'],
    ['IPv6 주소', 'https://[::1]/api/retail/prices'],
    ['해석할 수 없는 주소', 'not a url'],
  ])('%s는 요청하지 않고 SOURCE_URL_NOT_ALLOWED로 거부한다', async (_, url) => {
    // Arrange
    const fetch = vi.fn<FetchLike>()

    // Act
    const error = await failure(client(fetch).get(url))

    // Assert
    expect(error.code).toBe('SOURCE_URL_NOT_ALLOWED')
    expect(error.retryable).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['루프백', '127.0.0.1'],
    ['사설망', '10.0.0.5'],
    ['사설망 172', '172.16.4.2'],
    ['사설망 192', '192.168.1.10'],
    ['링크 로컬(메타데이터)', '169.254.169.254'],
    ['IPv6 루프백', '::1'],
    ['IPv6 고유 로컬', 'fd00::1'],
    ['IPv4 매핑 IPv6', '::ffff:127.0.0.1'],
  ])('호스트가 %s 주소로 해석되면 요청하지 않는다', async (_, address) => {
    // Arrange
    const fetch = vi.fn<FetchLike>()

    // Act
    const error = await failure(client(fetch, { lookup: async () => [address] }).get(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_URL_NOT_ALLOWED')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('허용한 주소는 인증 머리글과 리다이렉트 차단을 설정해 요청하고, 원문 바이트와 허용 메타데이터를 반환한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () =>
      json('{"Items":[]}', {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          etag: '"v1"',
          'set-cookie': 'session=abc',
          'x-internal-trace': 'node-7',
        },
      }),
    )

    // Act
    const response = await client(fetch).get(URL_OK)

    // Assert
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe(URL_OK)
    expect(init?.redirect).toBe('manual')
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${KEY}`)
    expect(new TextDecoder().decode(response.bytes)).toBe('{"Items":[]}')
    expect(response.byteLength).toBe(12)
    expect(response.observedAt.toISOString()).toBe('2026-09-30T00:00:00.000Z')
    expect(response.evidenceUrl).toBe('https://prices.example.com/api/retail/prices')
    expect(response.metadata).toEqual({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      etag: '"v1"',
    })
  })

  it('인증 키 환경 변수가 없으면 요청하지 않고 SOURCE_NOT_CONFIGURED로 거부한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>()

    // Act
    const error = await failure(client(fetch, { env: {} }).get(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_NOT_CONFIGURED')
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('응답 제한과 오류(2C 4-1)', () => {
  it.each([301, 302, 307, 308])('%i 리다이렉트는 따라가지 않고 거부한다', async (status) => {
    // Arrange
    const fetch = vi.fn<FetchLike>(
      async () =>
        new Response(null, { status, headers: { location: 'https://evil.example.net/' } }),
    )

    // Act
    const error = await failure(client(fetch).get(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_REDIRECT_BLOCKED')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('요청 제한 시간은 20초이고, 시간이 지나면 요청을 중단하고 재시도 가능한 오류를 반환한다', async () => {
    // Arrange
    let aborted = false
    const fetch = vi.fn<FetchLike>(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )

    // Act
    const error = await failure(client(fetch, { timeoutMs: 10 }).get(URL_OK))

    // Assert
    expect(SOURCE_REQUEST_TIMEOUT_MS).toBe(20_000)
    expect(error.code).toBe('SOURCE_TIMEOUT')
    expect(error.retryable).toBe(true)
    expect(aborted).toBe(true)
  })

  it('본문을 읽는 중에 시간이 지나도 중단한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async (_, init) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"Items":'))
          init?.signal?.addEventListener('abort', () =>
            controller.error(new DOMException('aborted', 'AbortError')),
          )
        },
      })
      return new Response(stream, { status: 200 })
    })

    // Act
    const error = await failure(client(fetch, { timeoutMs: 10 }).get(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_TIMEOUT')
  })

  it('선언한 크기가 5MiB를 넘으면 본문을 읽지 않고 거부한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(
      async () =>
        new Response('{}', {
          headers: { 'content-length': String(SOURCE_MAX_RESPONSE_BYTES + 1) },
        }),
    )

    // Act
    const error = await failure(client(fetch).get(URL_OK))

    // Assert
    expect(SOURCE_MAX_RESPONSE_BYTES).toBe(5 * 1024 * 1024)
    expect(error.code).toBe('SOURCE_RESPONSE_TOO_LARGE')
    expect(error.retryable).toBe(false)
  })

  it('등록부가 출처별 한도를 정하면 그 한도를 사용한다(2D 7-3)', async () => {
    // Arrange: 기본 한도(5MiB)를 넘고 출처별 한도(8MiB) 안인 응답이다.
    const size = SOURCE_MAX_RESPONSE_BYTES + 1
    const fetch = vi.fn<FetchLike>(
      async () => new Response(new Uint8Array(size), { headers: { 'content-type': 'text/html' } }),
    )
    const large = new SourceHttpClient(
      { ...ENDPOINT, credential: undefined, maxBytes: 8 * 1024 * 1024 },
      { fetch, lookup: PUBLIC_ADDRESS, env: {} },
    )

    // Act
    const response = await large.get(URL_OK)

    // Assert
    expect(response.byteLength).toBe(size)
    expect(sourceEndpointOf('google-cloud-gpu-pricing-page')?.maxBytes).toBe(8 * 1024 * 1024)
  })

  it('크기를 선언하지 않은 본문도 읽은 바이트가 한도를 넘는 즉시 거부한다', async () => {
    // Arrange
    const chunk = new Uint8Array(1024)
    let pulled = 0
    const fetch = vi.fn<FetchLike>(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              pulled += 1
              controller.enqueue(chunk)
            },
          }),
        ),
    )

    // Act
    const error = await failure(client(fetch, { maxBytes: 4096 }).get(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_RESPONSE_TOO_LARGE')
    expect(pulled).toBeLessThan(10)
  })

  it('429는 Retry-After 초를 담은 재시도 가능 오류이고, 같은 요청을 반복하지 않는다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(
      async () => new Response('slow down', { status: 429, headers: { 'retry-after': '30' } }),
    )

    // Act
    const error = await failure(client(fetch).get(URL_OK))

    // Assert
    expect(error).toMatchObject({
      code: 'SOURCE_RATE_LIMITED',
      status: 429,
      retryable: true,
      retryAfterSeconds: 30,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('5xx는 재시도 가능이고, 4xx는 재시도 불가다', async () => {
    // Act
    const server = await failure(client(async () => new Response('', { status: 503 })).get(URL_OK))
    const denied = await failure(client(async () => new Response('', { status: 403 })).get(URL_OK))

    // Assert
    expect(server).toMatchObject({ code: 'SOURCE_HTTP_ERROR', status: 503, retryable: true })
    expect(denied).toMatchObject({ code: 'SOURCE_HTTP_ERROR', status: 403, retryable: false })
  })

  it('네트워크 오류는 원래 메시지를 포함하지 않는 재시도 가능 오류로 바꾼다', async () => {
    // Act
    const error = await failure(
      client(async () => {
        throw new TypeError(`connect failed for ${KEY}`)
      }).get(URL_OK),
    )

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_NETWORK_ERROR', retryable: true })
    expect(error.message).not.toContain(KEY)
  })

  it('오류 응답이 인증 키를 되돌려 보내도 오류와 메타데이터에 키와 본문을 포함하지 않는다', async () => {
    // Arrange
    const reflect: FetchLike = async (_, init) => {
      const header = new Headers(init?.headers).get('authorization') ?? ''
      return new Response(`invalid key ${header}`, {
        status: 401,
        headers: { 'x-request-id': header, etag: header },
      })
    }
    const echoed: FetchLike = async (_, init) =>
      json('{}', { headers: { etag: new Headers(init?.headers).get('authorization') ?? '' } })

    // Act
    const error = await failure(client(reflect).get(URL_OK))
    const response = await client(echoed).get(URL_OK)

    // Assert
    const serialized = JSON.stringify({ ...error, message: error.message, stack: error.stack })
    expect(serialized).not.toContain(KEY)
    expect(serialized).not.toContain('invalid key')
    expect(error.url).toBe('https://prices.example.com/api/retail/prices')
    expect(JSON.stringify(response.metadata)).not.toContain(KEY)
  })
})

describe('다음 페이지 주소(2C 4-1)', () => {
  it('같은 등록 출처의 다음 페이지 주소만 허용하고, 없으면 null이다', () => {
    // Arrange
    const http = client(vi.fn<FetchLike>())

    // Act and Assert
    expect(http.nextPageUrl(`${URL_OK}&$skip=1000`)).toBe(`${URL_OK}&$skip=1000`)
    expect(http.nextPageUrl(null)).toBeNull()
    expect(http.nextPageUrl(undefined)).toBeNull()
    expect(http.nextPageUrl('')).toBeNull()
  })

  it.each([
    'https://evil.example.net/api/retail/prices?$skip=1000',
    'http://prices.example.com/api/retail/prices?$skip=1000',
    '/api/retail/prices?$skip=1000',
    'https://prices.example.com/other',
  ])('다른 출처나 상대 주소의 다음 페이지 %s는 SOURCE_URL_NOT_ALLOWED다', (next) => {
    // Arrange
    const http = client(vi.fn<FetchLike>())

    // Act and Assert
    expect(() => http.nextPageUrl(next)).toThrow(
      expect.objectContaining({ code: 'SOURCE_URL_NOT_ALLOWED' }),
    )
  })
})

describe('10진 숫자 원문 보존(2C 4-1)', () => {
  it('JSON 숫자를 부동소수점으로 바꾸지 않고 원래 표기로 보존한다', () => {
    // Act
    const body = parseLosslessJson(
      '{"retailPrice":0.10000000000000001,"unit":1e6,"count":12345678901234567890,"neg":-0.5,"text":"0.1","ok":true,"none":null,"list":[1.10,2]}',
    ) as Record<string, unknown>

    // Assert
    expect(body.retailPrice).toEqual(new LosslessNumber('0.10000000000000001'))
    expect(body.unit).toEqual(new LosslessNumber('1e6'))
    expect(body.count).toEqual(new LosslessNumber('12345678901234567890'))
    expect(body.neg).toEqual(new LosslessNumber('-0.5'))
    expect(body.text).toBe('0.1')
    expect(body.ok).toBe(true)
    expect(body.none).toBeNull()
    expect(body.list).toEqual([new LosslessNumber('1.10'), new LosslessNumber('2')])
    expect(String(body.retailPrice)).toBe('0.10000000000000001')
  })

  it('getJson은 원문 바이트와 보존한 숫자를 함께 반환한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () => json('{"retailPrice":0.00012}'))

    // Act
    const { response, body } = await client(fetch).getJson(URL_OK)

    // Assert
    expect(new TextDecoder().decode(response.bytes)).toBe('{"retailPrice":0.00012}')
    expect(body).toEqual({ retailPrice: new LosslessNumber('0.00012') })
  })

  it('키가 포함된 본문은 JSON 파싱 전에 거부하고, 그 밖의 잘못된 JSON은 형식 오류다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () => json(`<html>${KEY}</html>`))

    // Act
    const error = await failure(client(fetch).getJson(URL_OK))

    // Assert
    expect(error.code).toBe('SOURCE_SENSITIVE_RESPONSE')
    expect(error.message).not.toContain(KEY)
    await expect(client(async () => json('not-json')).getJson(URL_OK)).rejects.toMatchObject({
      code: 'SOURCE_INVALID_JSON',
    })
  })
})

describe('서버 출처 등록부(2C 4-1)', () => {
  it('등록한 커넥터 종류만 요청 주소와 키 참조를 반환하고, 알 수 없는 종류는 null이다', () => {
    // Act
    const openRouter = sourceEndpointOf('openrouter-models')
    const azure = sourceEndpointOf('azure-retail-prices')

    // Assert
    expect(openRouter).toMatchObject({
      origin: 'https://openrouter.ai',
      pathPrefixes: ['/api/v1/models'],
    })
    expect(azure).toMatchObject({
      origin: 'https://prices.azure.com',
      pathPrefixes: ['/api/retail/prices'],
    })
    expect(azure?.credential).toBeUndefined()
    expect(sourceEndpointOf('manual-json')).toBeNull()
    expect(sourceEndpointOf('https://evil.example.net')).toBeNull()
    expect(sourceEndpointOf('__proto__')).toBeNull()
  })
})
