import { describe, expect, it, vi } from 'vitest'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import {
  INFERENCEX_BENCHMARKS_URL,
  INFERENCEX_PARSER_VERSION,
  InferenceXSourceConnector,
} from '@/infrastructure/ingestion/inferencex/inferencex-source-connector'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import {
  INFERENCEX_HARDWARE,
  INFERENCEX_MODELS,
  sourceEndpointOf,
} from '@/infrastructure/ingestion/source-registry'
import benchmarks from '../../../support/inferencex/benchmarks-minimax-m3.json'

const MODELS = [
  { key: 'qwen3.5', name: 'Qwen-3.5-397B-A17B' },
  { key: 'minimaxm3', name: 'MiniMax-M3' },
] as const

function connector(...bodies: unknown[]) {
  const queue = [...bodies]
  const fetch = vi.fn<FetchLike>(async () => {
    const body = queue.shift()
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  const http = new SourceHttpClient(sourceEndpointOf('inferencex-benchmarks')!, {
    fetch,
    lookup: async () => ['104.21.1.1'],
  })
  return { fetch, source: new InferenceXSourceConnector(http, MODELS) }
}

const requested = (fetch: ReturnType<typeof connector>['fetch'], index = 0) =>
  new URL(String(fetch.mock.calls[index]![0]))

describe('InferenceX 벤치마크 수집 커넥터(2C 5-1)', () => {
  it('첫 페이지는 등록한 첫 모델의 공개 benchmarks를 요청하고, 다음 모델의 커서를 반환한다', async () => {
    // Arrange
    const { fetch, source } = connector([])

    // Act
    const page = await source.fetchPage(null)

    // Assert
    const url = requested(fetch)
    expect(url.origin + url.pathname).toBe(INFERENCEX_BENCHMARKS_URL)
    expect(url.searchParams.get('model')).toBe('Qwen-3.5-397B-A17B')
    expect(page.nextCursor).toBe('1')
    expect(page.evidence).toMatchObject({
      sourceUrl: INFERENCEX_BENCHMARKS_URL,
      contentType: 'application/json',
    })
    expect(page.rows).toEqual([])
    expect(page.benchmarkRows).toEqual([])
    expect(page.skipped).toEqual([{ location: 'qwen3.5', code: 'NOT_OFFERED' }])
    expect(source.parserVersion).toBe(INFERENCEX_PARSER_VERSION)
  })

  it('고정 길이 행을 측정 행으로 옮기고, 에이전트·미등록 하드웨어·다른 모델 키의 행은 사유만 기록한다', async () => {
    // Arrange
    const { source } = connector(benchmarks)

    // Act
    const page = await source.fetchPage('1')

    // Assert
    expect(page.nextCursor).toBeNull()
    const hardware = new Set(page.benchmarkRows!.map(({ row }) => row.hardware))
    expect([...hardware].sort()).toEqual(['b200', 'mi355x'])
    const first = page.benchmarkRows![0]!
    expect(first.location).toBe('minimaxm3[0]')
    expect(first.row).toMatchObject({
      model: 'minimaxm3',
      hardware: 'b200',
      framework: 'vllm',
      precision: 'fp8',
      specDecoding: 'none',
      disaggregated: false,
      benchmarkType: 'fixed',
      isl: 8192,
      osl: 1024,
      concurrency: 1,
    })
    expect(first.row.tputPerGpu.toString()).toBe('236.53541')
    expect(first.row.meanInteractivity!.toString()).toBe('221.542544')
    expect(first.image).toMatch(/^vllm\/vllm-openai:/)
    const codes = new Set(page.skipped.map(({ code }) => code))
    expect(codes).toEqual(new Set(['AGENTIC_SCENARIO', 'UNKNOWN_HARDWARE']))
    expect(page.benchmarkRows!.length + page.skipped.length).toBe(benchmarks.length)
  })

  it('요청한 모델과 다른 모델 키의 행은 곡선에 넣지 않는다', async () => {
    // Arrange
    const other = benchmarks.slice(0, 2).map((row) => ({ ...row, model: 'minimaxm2' }))
    const { source } = connector(other)

    // Act
    const page = await source.fetchPage('1')

    // Assert
    expect(page.benchmarkRows).toEqual([])
    expect(page.skipped.map(({ code }) => code)).toEqual(['OTHER_MODEL_KEY', 'OTHER_MODEL_KEY'])
  })

  it('응답이 등록한 스키마와 다르거나 JSON이 아니면, 후보 없이 구조 변경으로 중단한다', async () => {
    // Arrange
    const broken = [{ ...benchmarks[0], metrics: 'none' }]

    // Act
    const results = await Promise.allSettled([
      connector(broken).source.fetchPage(null),
      connector({ rows: [] }).source.fetchPage(null),
      connector('<html>').source.fetchPage(null),
    ])

    // Assert
    for (const result of results) {
      expect(result.status).toBe('rejected')
      const error = (result as PromiseRejectedResult).reason as SourceConnectorError
      expect(error).toBeInstanceOf(SourceConnectorError)
      expect(error.code).toBe('SOURCE_STRUCTURE_CHANGED')
      expect(error.retryable).toBe(false)
    }
  })

  it('등록 모델 범위 밖이거나 숫자가 아닌 커서는 거부한다', async () => {
    // Arrange
    const { source, fetch } = connector()

    // Act
    const results = await Promise.allSettled([
      source.fetchPage('2'),
      source.fetchPage('-1'),
      source.fetchPage('x'),
    ])

    // Assert
    expect(
      results.map(
        (result) => ((result as PromiseRejectedResult).reason as SourceConnectorError).code,
      ),
    ).toEqual(['SOURCE_CURSOR_INVALID', 'SOURCE_CURSOR_INVALID', 'SOURCE_CURSOR_INVALID'])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('등록부는 후보 모델 4개와 GPU 10종을 등록하고, 커넥터 목록은 InferenceX 출처를 만든다', () => {
    // Act
    const resolved = new RegisteredSourceConnectors().connectorFor({
      id: 'source',
      kind: 'throughput',
      scope: { kind: 'public' },
      connectorType: 'inferencex-benchmarks',
      parserVersion: INFERENCEX_PARSER_VERSION,
      enabled: true,
      autoPublish: false,
    })

    // Assert
    expect(INFERENCEX_MODELS.map(({ key }) => key)).toEqual([
      'qwen3.5',
      'kimik2.5',
      'dsv4',
      'minimaxm3',
    ])
    expect(INFERENCEX_HARDWARE).toEqual([
      'h100',
      'h200',
      'b200',
      'b300',
      'gb200',
      'gb300',
      'mi300x',
      'mi325x',
      'mi350x',
      'mi355x',
    ])
    expect(resolved?.parserVersion).toBe(INFERENCEX_PARSER_VERSION)
  })
})
