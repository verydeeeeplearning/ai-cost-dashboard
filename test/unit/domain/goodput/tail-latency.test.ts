import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  evaluateTailLatency,
  type TailLatencyLimits,
  type TailLatencyMetric,
  type TailLatencyRow,
} from '@/domain/goodput/tail-latency'
import {
  SYNTHETIC_TAIL_LIMITS as limits,
  SYNTHETIC_TAIL_ROW_REF as ref,
  syntheticTailRow,
} from '../../../support/goodput/tail-latency'

function replaceTtft(patch: Record<string, unknown>): TailLatencyRow {
  const row = syntheticTailRow()
  return { ...row, ttftP99: { ...row.ttftP99!, ...patch } as TailLatencyMetric }
}
function expectRejected(row: TailLatencyRow, field: string, inputLimits = limits): void {
  try {
    evaluateTailLatency(row, inputLimits)
    expect.fail('잘못된 입력을 허용했다.')
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  }
}

describe('동일 원시 행의 p99 tail 지연 판정', () => {
  it.each([
    ['99.999999999999', '9.999999999999', 'satisfied', 'satisfied', 'satisfied'],
    ['100', '10', 'satisfied', 'satisfied', 'satisfied'],
    ['100.000000000001', '10', 'violated', 'violated', 'satisfied'],
    ['100', '10.000000000001', 'violated', 'satisfied', 'violated'],
    ['101', '11', 'violated', 'violated', 'violated'],
    [null, null, 'undetermined', 'undetermined', 'undetermined'],
    [null, '10', 'undetermined', 'undetermined', 'satisfied'],
    ['100', null, 'undetermined', 'satisfied', 'undetermined'],
    [null, '11', 'violated', 'undetermined', 'violated'],
    ['101', null, 'violated', 'violated', 'undetermined'],
  ] as const)('TTFT %s·ITL %s의 전체 판정은 %s이다', (ttft, itl, status, ttftStatus, itlStatus) => {
    const result = evaluateTailLatency(syntheticTailRow(ttft, itl), limits)
    expect(result.status).toBe(status)
    expect(result.checks.ttft.status).toBe(ttftStatus)
    expect(result.checks.itl.status).toBe(itlStatus)
    const reasons = {
      satisfied: 'P99_WITHIN_LIMIT',
      violated: 'P99_LIMIT_EXCEEDED',
      undetermined: 'P99_MISSING',
    }
    expect(result.checks.ttft.reasonCode).toBe(reasons[ttftStatus])
    expect(result.checks.itl.reasonCode).toBe(reasons[itlStatus])
  })

  it('측정 원문·단위·원시 행 ID와 해시를 항목별로 보존한다', () => {
    const result = evaluateTailLatency(syntheticTailRow('100.00', null), limits)
    expect(result.engineVersion).toBe('goodput-tail-latency-v1')
    expect(result.row).toEqual(ref)
    expect(result.checks.ttft).toEqual({
      kind: 'ttft',
      status: 'satisfied',
      reasonCode: 'P99_WITHIN_LIMIT',
      row: ref,
      sourceField: '/metrics/p99_ttft',
      measured: { statistic: 'p99', value: '100.00', unit: 'ms' },
      limit: { value: '100', unit: 'ms' },
    })
    expect(result.checks.itl).toMatchObject({
      row: ref,
      sourceField: null,
      measured: null,
      reasonCode: 'P99_MISSING',
    })
  })

  it.each([
    ['s', '0.1', 'satisfied'],
    ['us', '100000', 'satisfied'],
    ['ns', '100000000', 'satisfied'],
    ['s', '0.100000000001', 'violated'],
    ['ns', '100000000.000000000001', 'violated'],
  ] as const)('%s 단위 %s를 정확히 비교해 %s로 판정한다', (unit, value, expected) => {
    expect(evaluateTailLatency(replaceTtft({ unit, value }), limits).status).toBe(expected)
  })

  it('12자리보다 작은 변환 경계도 반올림해서 충족으로 바꾸지 않는다', () => {
    const fineLimits: TailLatencyLimits = {
      ttft: { value: '0.000000000001', unit: 'ms' },
      itl: limits.itl,
    }
    expect(
      evaluateTailLatency(replaceTtft({ value: '0.000001', unit: 'ns' }), fineLimits).status,
    ).toBe('satisfied')
    expect(
      evaluateTailLatency(replaceTtft({ value: '0.000001000001', unit: 'ns' }), fineLimits).status,
    ).toBe('violated')
  })

  it('측정과 한도의 단위가 달라도 큰 정수의 최하위 차이를 보존한다', () => {
    const huge = '9007199254740993000000'
    const hugeLimits: TailLatencyLimits = {
      ttft: { value: huge, unit: 'us' },
      itl: limits.itl,
    }
    expect(
      evaluateTailLatency(
        replaceTtft({ value: '9007199254740993000000001', unit: 'ns' }),
        hugeLimits,
      ).status,
    ).toBe('violated')
  })

  it('0 실측과 0 한도는 충족하지만 누락을 0으로 채우지 않는다', () => {
    const zeroLimits: TailLatencyLimits = {
      ttft: { value: '0', unit: 'ns' },
      itl: { value: '0', unit: 'ms' },
    }
    expect(evaluateTailLatency(syntheticTailRow('0', '0'), zeroLimits).status).toBe('satisfied')
    expect(evaluateTailLatency(syntheticTailRow(null, null), zeroLimits).status).toBe(
      'undetermined',
    )
  })

  it.each(['mean', 'average', 'median', 'p95'])('%s 통계의 p99 대체를 거부한다', (statistic) => {
    expectRejected(replaceTtft({ statistic }), 'ttftP99.statistic')
  })

  it.each(['/metrics/mean_ttft', '/metrics/median_ttft', '/metrics/p95_ttft'])(
    'p99로 이름만 바꾼 원시 필드 %s를 거부한다',
    (sourceField) => expectRejected(replaceTtft({ sourceField }), 'ttftP99.sourceField'),
  )

  it('ITL 대신 TPOT 또는 TTFT를 끼워 넣지 않는다', () => {
    const row = syntheticTailRow()
    expectRejected(
      { ...row, itlP99: { ...row.itlP99!, sourceField: '/metrics/p99_tpot' } },
      'itlP99.sourceField',
    )
    expectRejected({ ...row, itlP99: row.ttftP99 }, 'itlP99.kind')
  })

  it.each([
    ['다른 행', { ...ref, rowId: 'synthetic-tail-row-002' }],
    ['다른 해시', { ...ref, rawRowHash: 'b'.repeat(64) }],
  ])('%s의 TTFT를 합성하지 않는다', (_name, row) => {
    expectRejected(replaceTtft({ row }), 'ttftP99.row')
  })

  it('알려진 위반이 있어도 다른 행의 ITL을 먼저 거부한다', () => {
    const row = syntheticTailRow('101', '10')
    expectRejected(
      { ...row, itlP99: { ...row.itlP99!, row: { ...ref, rowId: 'other' } } },
      'itlP99.row',
    )
  })

  it.each(['', 'f'.repeat(63), 'g'.repeat(64), 'A'.repeat(64)])(
    '잘못된 원시 해시 %s를 거부한다',
    (rawRowHash) => expectRejected({ ...syntheticTailRow(), rawRowHash }, 'row.rawRowHash'),
  )

  it.each(['', ' ', ' row ', 'x'.repeat(201)])('잘못된 행 ID를 거부한다', (rowId) => {
    expectRejected({ ...syntheticTailRow(), rowId }, 'row.rowId')
  })

  it.each(['tokens/s', 'seconds', '', 'µs'])('명시되지 않은 단위 %s를 거부한다', (unit) => {
    expectRejected(replaceTtft({ unit }), 'ttftP99.unit')
  })

  it.each(['-1', 'NaN', 'Infinity', '1e-9', '0.0000000000001', '1'.repeat(41)])(
    '허용되지 않은 값 %s를 거부한다',
    (value) => expectRejected(replaceTtft({ value }), 'ttftP99.value'),
  )

  it('측정이 없어도 잘못된 한도와 undefined 누락을 거부한다', () => {
    expectRejected(syntheticTailRow(null, null), 'limits.ttft.unit', {
      ...limits,
      ttft: { value: '100', unit: 'tokens/s' },
    } as unknown as TailLatencyLimits)
    expectRejected(syntheticTailRow(null, null), 'limits.itl.value', {
      ...limits,
      itl: { value: '-1', unit: 'ms' },
    })
    expectRejected(
      { ...syntheticTailRow(), ttftP99: undefined } as unknown as TailLatencyRow,
      'ttftP99',
    )
  })

  it('호출 후 입력 변경이 이미 반환한 근거를 바꾸지 않는다', () => {
    const row = structuredClone(syntheticTailRow())
    const inputLimits = structuredClone(limits)
    const before = JSON.stringify({ row, inputLimits })
    const result = evaluateTailLatency(row, inputLimits)
    expect(JSON.stringify({ row, inputLimits })).toBe(before)
    Object.assign(row, { rowId: 'changed' })
    Object.assign(row.ttftP99!, { value: '999', row: { ...ref, rowId: 'changed' } })
    Object.assign(inputLimits.ttft, { value: '999' })
    expect(result.row).toEqual(ref)
    expect(result.checks.ttft.measured?.value).toBe('100')
    expect(result.checks.ttft.limit.value).toBe('100')
  })
  it.each([
    '/metrics/ttft_p99_ms',
    '/metrics/p99_ttft_ms',
    '/metrics/ttft/p99',
    '/metrics/ttft_p99',
    '/metrics/p99_ttft',
  ])('명시된 p99 원시 필드 %s를 소비한다', (sourceField) => {
    expect(evaluateTailLatency(replaceTtft({ sourceField }), limits).status).toBe('satisfied')
  })

  it('기존 900ms·80ms 합성 반례를 평균 대신 그대로 소비한다', () => {
    const row = syntheticTailRow('900', '80')
    const result = evaluateTailLatency(
      {
        ...row,
        ttftP99: { ...row.ttftP99!, sourceField: '/metrics/ttft_p99_ms' },
        itlP99: { ...row.itlP99!, sourceField: '/metrics/itl_p99_ms' },
      },
      { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } },
    )
    expect(result.checks.ttft).toMatchObject({ status: 'violated', measured: { value: '900' } })
    expect(result.checks.itl).toMatchObject({ status: 'violated', measured: { value: '80' } })
  })

  it('원시 필드에 표시된 단위와 명시 단위가 다르면 거부한다', () => {
    expectRejected(replaceTtft({ sourceField: '/metrics/ttft_p99_s' }), 'ttftP99.sourceField')
  })
})
