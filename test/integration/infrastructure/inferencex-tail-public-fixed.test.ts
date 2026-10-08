import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { evaluateTailLatency } from '@/domain/goodput/tail-latency'
import {
  inferenceXRowOf,
  inferenceXTailLatencyRowOf,
} from '@/infrastructure/ingestion/inferencex/benchmark-rows'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { InferenceXConnector } from '@/infrastructure/ingestion/inferencex/connector'
import {
  InferenceXSourceConnector,
  INFERENCEX_PARSER_VERSION,
} from '@/infrastructure/ingestion/inferencex/inferencex-source-connector'
import { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'
import rawRows from '../../support/inferencex/benchmarks-minimax-m3.json'
import { syntheticInferenceXTailRow } from '../../support/inferencex/tail-adapter'

const limits = { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } } as const

describe('실제 공개 고정 자료와 합성 tail의 수입 경로', () => {
  it('기존 공개 44행 원문을 변경하지 않고 모두 실제 결측으로 판정한다', () => {
    expect(
      createHash('sha256')
        .update(readFileSync('test/support/inferencex/benchmarks-minimax-m3.json'))
        .digest('hex'),
    ).toBe('1f29be5a1dd4c7430c3b7027528b2bb2cb56a05532465dd930bb3d631f473227')
    const parsed = benchmarkRowsSchema.parse(rawRows)
    expect(parsed).toHaveLength(44)
    for (const row of parsed) {
      const tail = inferenceXTailLatencyRowOf(row)
      expect(inferenceXRowOf(row).tailLatency).toEqual(tail)
      expect(tail.rowId).toBe(String(row.id))
      expect(tail.rawRowHash).toMatch(/^[0-9a-f]{64}$/)
      expect(evaluateTailLatency(tail, limits)).toMatchObject({
        status: 'undetermined',
        checks: { ttft: { reasonCode: 'P99_MISSING' }, itl: { reasonCode: 'P99_MISSING' } },
      })
    }
  })

  it('실제 InferenceXConnector의 mock 응답→parser 경로가 p99 원문 근거를 보존한다', async () => {
    const original = syntheticInferenceXTailRow()
    const source = new InferenceXConnector({
      fetch: vi.fn(async () => new Response(JSON.stringify([original]), { status: 200 })),
      sleep: async () => {},
      now: () => new Date('2026-10-08T00:00:00Z'),
    })
    const result = await source.getBenchmarks('synthetic-model')
    const tail = inferenceXTailLatencyRowOf(result.data[0]!)
    expect(tail.ttftP99?.value).toBe('900')
    expect(result.request.apiVersion).toBe('v1')
    expect(evaluateTailLatency(tail, limits).status).toBe('violated')
  })

  it('실제 SourceConnector의 mock HTTP→parser→normalizer 경로가 같은 행 tail을 전달한다', async () => {
    const original = { ...syntheticInferenceXTailRow(), model: 'minimaxm3' }
    const http = new SourceHttpClient(sourceEndpointOf('inferencex-benchmarks')!, {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify([original]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
      lookup: async () => ['104.21.1.1'],
    })
    const source = new InferenceXSourceConnector(http, [{ key: 'minimaxm3', name: 'MiniMax-M3' }])
    const page = await source.fetchPage(null)
    expect(source.parserVersion).toBe(INFERENCEX_PARSER_VERSION)
    expect(source.parserVersion).toBe('inferencex-benchmarks/1')
    expect(page.evidence.bytes).toEqual(new TextEncoder().encode(JSON.stringify([original])))
    expect(page.benchmarkRows).toHaveLength(1)
    const tail = page.benchmarkRows![0]!.row.tailLatency!
    expect(tail.rowId).toBe(original.id)
    expect(evaluateTailLatency(tail, limits).status).toBe('violated')
  })
})
