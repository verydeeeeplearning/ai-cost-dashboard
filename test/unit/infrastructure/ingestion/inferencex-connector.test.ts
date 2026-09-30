import { describe, expect, it, vi } from 'vitest'
import {
  INFERENCEX_USER_AGENT,
  InferenceXConnector,
  InferenceXRequestError,
  InferenceXSchemaError,
  type FetchLike,
} from '@/infrastructure/ingestion/inferencex/connector'
import benchmarks from '../../../support/inferencex/benchmarks-minimax-m3.json'
import gpuSpecs from '../../../support/inferencex/gpu-specs.json'
import options from '../../../support/inferencex/options.json'

const BASE_URL = 'https://inferencex.semianalysis.com/api/v1'
const MIB = 1024 * 1024

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, ...init })

/** 요청 주소별 응답을 차례로 반환하는 가짜 fetch다. */
function fakeFetch(...responses: (Response | Error)[]) {
  const queue = [...responses]
  return vi.fn<FetchLike>(async () => {
    const next = queue.shift()
    if (next === undefined) throw new Error('응답이 더 없다')
    if (next instanceof Error) throw next
    return next
  })
}

/** 시각과 대기를 흉내 낸다. 대기하면, 시각이 그만큼 흐른다. */
function fakeTimer(start = Date.parse('2026-09-29T05:00:00Z')) {
  let now = start
  return {
    now: () => new Date(now),
    sleep: vi.fn(async (ms: number) => {
      now += ms
    }),
    advance: (ms: number) => {
      now += ms
    },
  }
}

function connector(fetch: FetchLike, timer = fakeTimer()) {
  return new InferenceXConnector({ fetch, now: timer.now, sleep: timer.sleep })
}

describe('InferenceXConnector 응답 검증', () => {
  it('선택지, GPU 사양, 벤치마크 응답을 검증하고, 조회 기록(주소, 상태, 응답 크기, 조회 시각, API 버전)을 반환한다', async () => {
    // Arrange
    const fetch = fakeFetch(json(options), json(gpuSpecs), json(benchmarks))
    const source = connector(fetch)

    // Act
    const optionsResult = await source.getOptions()
    const specsResult = await source.getGpuSpecs()
    const rowsResult = await source.getBenchmarks('MiniMax-M3')

    // Assert
    expect(optionsResult.data.models.map(({ name }) => name)).toContain('Qwen-3.5-397B-A17B')
    expect(optionsResult.data.hardware.find(({ key }) => key === 'b200')?.costPerHour).toEqual({
      h: 1.73,
      r: 3.7,
    })
    expect(specsResult.data.chips.map(({ key }) => key)).toContain('gb200-nvl72')
    expect(rowsResult.data).toHaveLength(benchmarks.length)
    expect(rowsResult.request).toEqual({
      url: `${BASE_URL}/benchmarks?model=MiniMax-M3`,
      status: 200,
      bytes: new TextEncoder().encode(JSON.stringify(benchmarks)).length,
      retrievedAt: '2026-09-29T05:00:02.000Z',
      apiVersion: 'v1',
    })
    expect(optionsResult.request.apiVersion).toBe('v1')
  })

  it('알 수 없는 필드와 문자열 지표 값은 허용하고, 사용하는 필드만 검사한다', async () => {
    // Arrange: options의 frameworks와 행의 curve_date는 스키마에 없는 필드다.
    const row = { ...benchmarks[0], metrics: { ...benchmarks[0]?.metrics, router_name: 'vllm' } }
    const source = connector(fakeFetch(json([row])))

    // Act
    const result = await source.getBenchmarks('MiniMax-M3')

    // Assert
    expect(result.data[0]?.metrics.tput_per_gpu).toBe(benchmarks[0]?.metrics.tput_per_gpu)
  })

  it.each([
    ['hardware', 'hardware'],
    ['metrics', 'metrics'],
    ['benchmark_type', 'benchmark_type'],
  ])('필수 필드 %s가 없으면, 스키마 오류로 거부하고, 위치를 알린다', async (field, path) => {
    // Arrange
    const row = Object.fromEntries(
      Object.entries(benchmarks[0] ?? {}).filter(([key]) => key !== field),
    )
    const source = connector(fakeFetch(json([row])))

    // Act
    const error = await source.getBenchmarks('MiniMax-M3').catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(InferenceXSchemaError)
    expect((error as InferenceXSchemaError).issues.map((issue) => issue.path)).toContain(
      `0.${path}`,
    )
  })

  it('JSON이 아닌 응답은 요청 오류로 거부한다', async () => {
    // Act
    const error = await connector(fakeFetch(new Response('<html>', { status: 200 })))
      .getOptions()
      .catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(InferenceXRequestError)
    expect((error as InferenceXRequestError).message).toContain('JSON')
  })
})

describe('InferenceXConnector 응답 크기 한도', () => {
  it('응답 길이 머리글이 5MiB를 넘으면, 본문을 읽지 않고 거부한다', async () => {
    // Arrange
    const response = json(benchmarks, { headers: { 'content-length': String(5 * MIB + 1) } })
    const text = vi.spyOn(response, 'text')

    // Act
    const error = await connector(fakeFetch(response))
      .getBenchmarks('MiniMax-M3')
      .catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(InferenceXRequestError)
    expect((error as Error).message).toContain('5242880')
    expect(text).not.toHaveBeenCalled()
  })

  it('응답 길이 머리글이 없어도, 본문이 5MiB를 넘으면, 거부한다', async () => {
    // Arrange
    const body = `[${' '.repeat(5 * MIB)}]`

    // Act
    const error = await connector(fakeFetch(new Response(body, { status: 200 })))
      .getBenchmarks('MiniMax-M3')
      .catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(InferenceXRequestError)
  })
})

describe('InferenceXConnector 오류와 재시도', () => {
  it.each([400, 404])('%i 응답은 재시도하지 않고 상태 코드와 함께 거부한다', async (status) => {
    // Arrange
    const fetch = fakeFetch(json({ error: 'bad' }, { status }))

    // Act
    const error = await connector(fetch)
      .getBenchmarks('Unknown')
      .catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(InferenceXRequestError)
    expect((error as InferenceXRequestError).status).toBe(status)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('500 응답은 최대 2회 재시도하고, 계속 실패하면, 거부한다', async () => {
    // Arrange
    const fetch = fakeFetch(
      json({}, { status: 500 }),
      json({}, { status: 502 }),
      json({}, { status: 500 }),
    )

    // Act
    const error = await connector(fetch)
      .getOptions()
      .catch((caught: unknown) => caught)

    // Assert
    expect((error as InferenceXRequestError).status).toBe(500)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('네트워크 오류나 500 응답 뒤에 성공하면, 결과를 반환한다', async () => {
    // Arrange
    const fetch = fakeFetch(new TypeError('fetch failed'), json({}, { status: 503 }), json(options))

    // Act
    const result = await connector(fetch).getOptions()

    // Assert
    expect(result.data.apiVersion).toBe('v1')
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})

describe('InferenceXConnector 요청 방식', () => {
  it('gzip 압축과 JSON 형식을 요청하고, 번들 검사에 사용하는 도구 식별 문자열을 보낸다', async () => {
    // Arrange
    const fetch = fakeFetch(json(options))

    // Act
    await connector(fetch).getOptions()

    // Assert
    const [url, init] = fetch.mock.calls[0] ?? []
    expect(url).toBe(`${BASE_URL}/views/options`)
    expect(new Headers(init?.headers).get('accept-encoding')).toBe('gzip')
    expect(new Headers(init?.headers).get('accept')).toBe('application/json')
    expect(new Headers(init?.headers).get('user-agent')).toBe(INFERENCEX_USER_AGENT)
  })

  it('요청 시작 간격을 최소 1초로 유지한다', async () => {
    // Arrange
    const timer = fakeTimer()
    const source = connector(fakeFetch(json(options), json(gpuSpecs)), timer)
    await source.getOptions()
    timer.advance(200)

    // Act
    await source.getGpuSpecs()

    // Assert
    expect(timer.sleep).toHaveBeenCalledWith(800)
  })

  it('모델 이름을 주소 매개변수로 부호화한다', async () => {
    // Arrange
    const fetch = fakeFetch(json([]))

    // Act
    await connector(fetch).getBenchmarks('Llama-3.3-70B-Instruct-FP8 & test')

    // Assert
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `${BASE_URL}/benchmarks?model=Llama-3.3-70B-Instruct-FP8+%26+test`,
    )
  })
})
