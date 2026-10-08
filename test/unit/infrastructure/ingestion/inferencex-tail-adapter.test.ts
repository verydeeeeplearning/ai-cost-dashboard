import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { evaluateTailLatency } from '@/domain/goodput/tail-latency'
import { groupBenchmarkRows } from '@/domain/platform/benchmarks/benchmark-group'
import {
  inferenceXRowOf,
  inferenceXTailLatencyRowOf,
} from '@/infrastructure/ingestion/inferencex/benchmark-rows'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { syntheticInferenceXTailRow } from '../../../support/inferencex/tail-adapter'

const limits = { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } } as const
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return (
      '{' +
      Object.keys(record)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(record[key]))
        .join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}
const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex')
const parse = (metrics?: Record<string, unknown>) =>
  benchmarkRowsSchema.parse([syntheticInferenceXTailRow(metrics)])[0]!

describe('실제 InferenceX parser→normalizer→tail leaf 연결', () => {
  it('기존 합성 900ms·80ms 반례의 p99 필드와 한도 위반을 보존한다', () => {
    const original = syntheticInferenceXTailRow()
    const parsed = benchmarkRowsSchema.parse([original])[0]!
    expect(parsed.metrics).toMatchObject({ ttft_p99_ms: '900', itl_p99_ms: '80' })
    const normalized = inferenceXRowOf(parsed)
    const tail = normalized.tailLatency!
    expect(tail).toMatchObject({
      rowId: original.id,
      rawRowHash: digest(original),
      rawRowCanonicalJson: canonical(original),
      rawRowHashVersion: 'inferencex-json-row/1',
      ttftP99: { value: '900', unit: 'ms', statistic: 'p99', sourceField: '/metrics/ttft_p99_ms' },
      itlP99: { value: '80', unit: 'ms', statistic: 'p99', sourceField: '/metrics/itl_p99_ms' },
    })
    expect(evaluateTailLatency(tail, limits)).toMatchObject({
      status: 'violated',
      checks: { ttft: { status: 'violated' }, itl: { status: 'violated' } },
    })
    expect(normalized.meanInteractivity?.toString()).toBe('60')
    expect(normalized.tputPerGpu.toString()).toBe('100')
    expect(normalized).not.toHaveProperty('jointRate')
  })

  it.each([
    ['ttft_p99_s', 'itl_p99_s', 's', '0.8', '0.07'],
    ['p99_ttft_ms', 'p99_itl_ms', 'ms', '800', '70'],
    ['ttft_p99_us', 'itl_p99_us', 'us', '800000', '70000'],
    ['p99_ttft_ns', 'p99_itl_ns', 'ns', '800000000', '70000000'],
  ] as const)('%s·%s의 명시 단위를 추정 없이 연결한다', (ttft, itl, unit, a, b) => {
    const row = parse({ [ttft]: a, [itl]: b })
    const tail = inferenceXTailLatencyRowOf(row)
    expect(tail.ttftP99?.unit).toBe(unit)
    expect(tail.itlP99?.unit).toBe(unit)
    expect(evaluateTailLatency(tail, limits).status).toBe('satisfied')
  })

  it('원시 문자열 12자리 p99를 legacy 소수 6자리로 반올림하지 않는다', () => {
    const tail = inferenceXTailLatencyRowOf(
      parse({
        ttft_p99_ms: '800.000000000001',
        itl_p99_ms: '70.000000000000',
      }),
    )
    expect(tail.ttftP99?.value).toBe('800.000000000001')
    expect(tail.itlP99?.value).toBe('70.000000000000')
    expect(evaluateTailLatency(tail, limits).status).toBe('violated')
  })

  it('이미 파싱된 JSON 숫자는 Number 표현을 보존하며 6자리로 줄이지 않는다', () => {
    const tail = inferenceXTailLatencyRowOf(
      parse({
        ttft_p99_ms: 800.123456789,
        itl_p99_ms: 1e-9,
      }),
    )
    expect(tail.ttftP99?.value).toBe('800.123456789')
    expect(tail.itlP99?.value).toBe('0.000000001')
  })

  it('평균·중앙값만 있으면 p99는 null이고 legacy normalized 필드는 같다', () => {
    const original = syntheticInferenceXTailRow({ mean_ttft: 0.2, median_tpot: 0.004 })
    const parsed = benchmarkRowsSchema.parse([original])[0]!
    const normalized = inferenceXRowOf(parsed)
    expect(normalized.tailLatency).toMatchObject({
      rowId: original.id,
      ttftP99: null,
      itlP99: null,
    })
    expect(inferenceXTailLatencyRowOf(parsed)).toMatchObject({
      rowId: original.id,
      rawRowHash: digest(original),
      ttftP99: null,
      itlP99: null,
    })
    expect(evaluateTailLatency(inferenceXTailLatencyRowOf(parsed), limits).status).toBe(
      'undetermined',
    )
    expect(
      JSON.parse(inferenceXTailLatencyRowOf(parsed).rawRowCanonicalJson).metrics,
    ).toMatchObject({ mean_ttft: 0.2, median_tpot: 0.004 })
  })

  it('없는 단위나 미지원 ticks 지표는 원문만 보존하고 p99로 추정하지 않는다', () => {
    const parsed = parse({ ttft_p99: '900', itl_p99_ticks: '80' })
    const tail = inferenceXTailLatencyRowOf(parsed)
    expect(tail.ttftP99).toBeNull()
    expect(tail.itlP99).toBeNull()
    expect(inferenceXRowOf(parsed).tailLatency).toEqual(tail)
    expect(JSON.parse(tail.rawRowCanonicalJson).metrics).toMatchObject({
      ttft_p99: '900',
      itl_p99_ticks: '80',
    })
  })

  it('명시 null 지표를 0으로 채우지 않는다', () => {
    const normalized = inferenceXRowOf(parse({ ttft_p99_ms: null, itl_p99_ms: null }))
    expect(normalized.tailLatency).toMatchObject({ ttftP99: null, itlP99: null })
    expect(evaluateTailLatency(normalized.tailLatency!, limits).status).toBe('undetermined')
  })

  it('TTFT 한 항목만 있어도 같은 행의 ITL 누락을 유지한다', () => {
    const tail = inferenceXTailLatencyRowOf(parse({ ttft_p99_ms: '900' }))
    expect(tail.itlP99).toBeNull()
    expect(evaluateTailLatency(tail, limits)).toMatchObject({
      status: 'violated',
      checks: { itl: { reasonCode: 'P99_MISSING' } },
    })
  })

  it.each([
    { ttft_p99_ms: '800', ttft_p99_s: '0.8' },
    { ttft_p99_ms: '800', p99_ttft_ms: '900' },
    { itl_p99_ms: '70', p99_itl_us: '70000' },
  ])('복수 p99 alias를 임의로 선택하지 않고 거부한다', (metrics) => {
    expect(benchmarkRowsSchema.safeParse([syntheticInferenceXTailRow(metrics)]).success).toBe(false)
  })

  it.each([
    '-1',
    'NaN',
    '1e3',
    '0.0000000000001',
    '1'.repeat(41),
    -1,
    Infinity,
    NaN,
    Number.MAX_SAFE_INTEGER + 1,
    true,
    { value: '900', unit: 'ms' },
  ])('지원 밖 p99 %s를 parser에서 거부한다', (value) => {
    expect(
      benchmarkRowsSchema.safeParse([syntheticInferenceXTailRow({ ttft_p99_ms: value })]).success,
    ).toBe(false)
  })

  it('hash는 schema가 탈락시키는 원문 필드와 실험 조건도 포함한다', () => {
    const original = syntheticInferenceXTailRow()
    const first = inferenceXTailLatencyRowOf(benchmarkRowsSchema.parse([original])[0]!)
    for (const patch of [{ rawNote: 'changed' }, { conc: 9 }, { disagg: true }]) {
      const changed = { ...original, ...patch }
      const next = inferenceXTailLatencyRowOf(benchmarkRowsSchema.parse([changed])[0]!)
      expect(next.rawRowHash).toBe(digest(changed))
      expect(next.rawRowHash).not.toBe(first.rawRowHash)
    }
  })

  it('원문 속성 순서를 바꿔도 같은 정규 JSON hash가 된다', () => {
    const original = syntheticInferenceXTailRow()
    const reversed = Object.fromEntries(Object.entries(original).reverse())
    expect(inferenceXTailLatencyRowOf(benchmarkRowsSchema.parse([reversed])[0]!).rawRowHash).toBe(
      digest(original),
    )
  })

  it('다른 행의 p99와 원문 hash metadata를 끼워 넣으면 거부한다', () => {
    const first = parse()
    const second = benchmarkRowsSchema.parse([
      {
        ...syntheticInferenceXTailRow({ ttft_p99_ms: '1', itl_p99_ms: '1' }),
        id: 'other-row',
      },
    ])[0]!
    expect(() =>
      inferenceXTailLatencyRowOf({
        ...first,
        metrics: second.metrics,
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      inferenceXTailLatencyRowOf({
        ...first,
        rawRowEvidence: second.rawRowEvidence,
      }),
    ).toThrow(InvalidInputError)
  })

  it('원문 hash·정규 JSON·hash version 변조를 거부한다', () => {
    const first = parse()
    for (const patch of [
      { rawRowHash: 'b'.repeat(64) },
      { canonicalJson: '{}' },
      { hashVersion: 'other/1' },
    ]) {
      expect(() =>
        inferenceXTailLatencyRowOf({
          ...first,
          rawRowEvidence: { ...first.rawRowEvidence!, ...patch },
        } as typeof first),
      ).toThrow(InvalidInputError)
    }
  })

  it('수입 parser를 거치지 않은 수동 행은 새 원시 근거로 가장하지 않는다', () => {
    const parsed = parse()
    const { rawRowEvidence: evidence, ...manual } = parsed
    expect(evidence.rowId).toBe(parsed.id)
    expect(() => inferenceXTailLatencyRowOf(manual)).toThrow(InvalidInputError)
  })

  it('반환 근거는 호출 후 입력 변경과 JSON 재직렬화에도 유지된다', () => {
    const raw = syntheticInferenceXTailRow()
    const parsed = benchmarkRowsSchema.parse([raw])[0]!
    const tail = inferenceXTailLatencyRowOf(parsed)
    Object.assign(raw.metrics, { ttft_p99_ms: '1' })
    expect(tail.ttftP99?.value).toBe('900')
    const wire = JSON.parse(JSON.stringify(inferenceXRowOf(parsed)))
    expect(wire.tailLatency.rawRowHash).toBe(digest(syntheticInferenceXTailRow()))
    expect(wire.tailLatency.ttftP99.value).toBe('900')
  })

  it('같은 평균·처리량의 곡선 그룹은 p99 존재 여부에 따라 바뀌지 않는다', () => {
    const meanOnly = inferenceXRowOf(parse({}))
    const withTail = inferenceXRowOf(parse())
    expect(groupBenchmarkRows([withTail])).toEqual(groupBenchmarkRows([meanOnly]))
  })
  it('서로 보완하는 두 원시 행의 TTFT·ITL을 같은 그룹이라도 합치지 않는다', () => {
    const raws = [
      { ...syntheticInferenceXTailRow({ ttft_p99_ms: '500' }), id: 'row-ttft' },
      { ...syntheticInferenceXTailRow({ itl_p99_ms: '50' }), id: 'row-itl' },
    ]
    const rows = benchmarkRowsSchema.parse(raws).map(inferenceXRowOf)
    const first = rows[0]!.tailLatency!
    const second = rows[1]!.tailLatency!
    expect(evaluateTailLatency(first, limits).status).toBe('undetermined')
    expect(evaluateTailLatency(second, limits).status).toBe('undetermined')
    expect(first.rawRowHash).not.toBe(second.rawRowHash)
    expect(() => evaluateTailLatency({ ...first, itlP99: second.itlP99 }, limits)).toThrow(
      InvalidInputError,
    )
    expect(groupBenchmarkRows(rows).groups).toHaveLength(1)
  })
  it.each([null, [], 'not-evidence'])(
    '잘못된 원시 근거 객체 %s를 명시적으로 거부한다',
    (evidence) => {
      const first = parse()
      expect(() =>
        inferenceXTailLatencyRowOf({
          ...first,
          rawRowEvidence: evidence,
        } as unknown as typeof first),
      ).toThrow(InvalidInputError)
    },
  )
})
