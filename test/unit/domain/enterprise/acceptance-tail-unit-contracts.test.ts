import { describe, expect, it } from 'vitest'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { inferenceXRowOf } from '@/infrastructure/ingestion/inferencex/benchmark-rows'
import { evaluateTailLatency } from '@/domain/goodput/tail-latency'
import {
  costLineRevisionSchema,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { fixture, money } from '../tca/ledger-fixture'
import { digest, rational } from '../../../support/enterprise-acceptance/numeric-oracles'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'

describe('V3 잔여 p99·차원 계약의 경계 증거', () => {
  it('[G04] 평균만 있는 행은 p99 원문으로 취급하지 않으며 tail metadata 유실을 별도 기록한다', async () => {
    // 숫자는 합성 계약 probe다. 공개 측정 행이나 공개 성능 검증으로 기록하지 않는다.
    const raw = {
      id: 'synthetic-tail-row',
      hardware: 'b200',
      framework: 'synthetic-framework',
      model: 'synthetic-model',
      precision: 'fp8',
      spec_method: 'none',
      disagg: false,
      benchmark_type: 'single_turn',
      isl: 1024,
      osl: 1024,
      conc: 8,
      date: '2026-10-01',
      metrics: { tput_per_gpu: 100, mean_intvty: 60, ttft_p99_ms: 900, itl_p99_ms: 80 },
    }
    const parsed = benchmarkRowsSchema.parse([raw])[0]!,
      normalized = inferenceXRowOf(parsed)
    expect(normalized.meanInteractivity?.toString()).toBe('60')
    expect(normalized.tputPerGpu.toString()).toBe('100')
    expect(normalized).not.toHaveProperty('jointRate')
    const keptTail = {
      ttft: Object.hasOwn(parsed.metrics, 'ttft_p99_ms'),
      itl: Object.hasOwn(parsed.metrics, 'itl_p99_ms'),
    }
    expect(keptTail).toEqual({ ttft: true, itl: true })
    const meanOnly = benchmarkRowsSchema.parse([
      { ...raw, metrics: { tput_per_gpu: 100, mean_intvty: 60 } },
    ])[0]!
    const normalizedMean = inferenceXRowOf(meanOnly)
    expect(normalizedMean.meanInteractivity?.toString()).toBe('60')
    expect(normalizedMean.tputPerGpu.toString()).toBe('100')
    expect(normalizedMean.tailLatency).toMatchObject({ ttftP99: null, itlP99: null })
    expect(normalized.tailLatency).toMatchObject({
      rowId: 'synthetic-tail-row',
      ttftP99: { value: '900', unit: 'ms', statistic: 'p99', sourceField: '/metrics/ttft_p99_ms' },
      itlP99: { value: '80', unit: 'ms', statistic: 'p99', sourceField: '/metrics/itl_p99_ms' },
    })
    const limits = {
      ttft: { value: '800', unit: 'ms' as const },
      itl: { value: '70', unit: 'ms' as const },
    }
    const evaluated = evaluateTailLatency(normalized.tailLatency!, limits)
    const meanEvaluation = evaluateTailLatency(normalizedMean.tailLatency!, limits)
    expect(evaluated).toMatchObject({
      status: 'violated',
      checks: { ttft: { status: 'violated' }, itl: { status: 'violated' } },
    })
    expect(meanEvaluation).toMatchObject({
      status: 'undetermined',
      checks: { ttft: { measured: null }, itl: { measured: null } },
    })
    expect(
      evaluateTailLatency(normalized.tailLatency!, {
        ttft: { value: '1', unit: 's' },
        itl: { value: '80000', unit: 'us' },
      }),
    ).toMatchObject({ status: 'satisfied' })
    await recordFollowup('tail-latency-contract', {
      criterion: 'G04',
      fullCriterionStatus: 'UNRUN',
      contractProbeStatus: 'PASS',
      dataMode: 'synthetic_contract_probe',
      publicMeasurement: false,
      raw,
      rawHash: digest(raw),
      limits: { ttftP99Ms: 800, itlP99Ms: 70 },
      independentExpected: { ttft: 'not_met', itl: 'not_met', meanOnly: 'undetermined' },
      actual: { parsed, normalized, keptTail, evaluated, meanEvaluation },
      limitation:
        'raw adapter and same-row evaluator connected; persisted factory/HTTP/UI and current rights remain integration scope',
      proposedOwnerFiles: [
        'src/domain/platform/benchmarks/benchmark-group.ts',
        'src/infrastructure/ingestion/inferencex/inferencex-schema.ts',
        'src/infrastructure/ingestion/inferencex/benchmark-rows.ts',
        'src/domain/goodput/',
      ],
    })
  })
  it('[T08] GB·GiB 변환 기대값을 독립 산식으로 남기고 rate 차원 부재를 실제 strict schema로 확인한다', async () => {
    const f = fixture()
    const line = {
      ...f.ledger.lines[3]!,
      quantity: { value: '1', unit: 'GB' },
      rate: money('1'),
      rateUnitQuantity: '1',
      originalAmount: calculatedCost(money('1')),
    }
    const wire = toTcaRevisionPayload(line)
    expect(costLineRevisionSchema.safeParse(wire).success).toBe(true)
    const dimension = { ...wire, rateUnit: 'GiB' }
    const parsed = costLineRevisionSchema.safeParse(dimension)
    expect(parsed.success).toBe(false)
    const ledger = {
      ...f.ledger,
      lines: f.ledger.lines.map((row) => (row.id === line.id ? line : row)),
    }
    const actual = evaluateCostLedger(f.boundary, ledger)
    const amount = actual.rows.find((row) => row.lineRevisionId === line.id)?.cost
    expect(amount).toMatchObject({ status: 'calculated' })
    if (amount?.status !== 'calculated') throw new Error('probe current amount')
    expect(amount.value.amount.toString()).toBe('1')
    const expectedGbAtGibRate = rational(1_000_000_000n, 1_073_741_824n)
    expect(expectedGbAtGibRate).toBe('0.931322574615')
    await recordFollowup('storage-unit-contract', {
      criterion: 'T08',
      fullCriterionStatus: 'PARTIAL',
      contractProbeStatus: 'PASS',
      dataMode: 'synthetic_contract_probe',
      unitConversionEvidencePresent: false,
      independentExpected: {
        GBbytes: '1000000000',
        GiBbytes: '1073741824',
        quantity: '1 GB',
        rate: '1 KRW/GiB',
        convertedAmount: expectedGbAtGibRate,
        absentConversion: 'restrict amount as unconfirmed',
      },
      acceptedCurrentPayload: wire,
      attemptedDimensionPayload: dimension,
      strictError: parsed.success ? null : parsed.error.issues,
      actualUndimensionedAmount: amount.value.amount.toString(),
      currency: 'KRW',
      limitation:
        'rate is Money plus numeric denominator; explicit rate dimension and conversion policy cannot be represented',
      proposedOwnerFiles: [
        'src/domain/tca/cost-line.ts',
        'src/domain/tca/cost-ledger.ts',
        'src/infrastructure/persistence/tca-ledger-schema.ts',
      ],
    })
  })
})
