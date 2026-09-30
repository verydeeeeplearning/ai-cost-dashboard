import { describe, expect, it } from 'vitest'
import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { PublishedPriceReader } from '@/application/platform/ports/published-prices'
import type {
  ScheduledCheckRecord,
  ScheduledCheckStore,
  ScheduledCheckType,
} from '@/application/platform/ports/scheduled-checks'
import {
  CheckModelPerformanceSource,
  RunAggregatorCrossCheck,
  SCHEDULED_CHECK_RESERVE_MS,
} from '@/application/platform/use-cases/ingestion/scheduled-checks'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'

const NOW = new Date('2026-10-01T03:00:00.000Z')
const DEADLINE = new Date(NOW.getTime() + 300_000)

function price(overrides: Partial<PriceRevision>): PriceRevision {
  return {
    id: 'rev',
    scope: { kind: 'public' },
    logicalKey: 'k',
    modelId: 'gpt-oss-120b',
    optionId: 'o',
    provider: 'Cerebras',
    channel: 'cerebras',
    region: null,
    dimension: 'input_token',
    unitQuantity: '1',
    rate: '0.00000035',
    currency: 'USD',
    conditions: {},
    effectiveFrom: null,
    effectiveUntil: null,
    effectiveDateStatus: 'unknown',
    evidenceIds: ['e'],
    conversionFxRevisionId: null,
    contentHash: 'h',
    ...overrides,
  }
}

const PRICES: readonly PriceRevision[] = [
  price({ id: 'in' }),
  price({ id: 'out', dimension: 'output_token', unitQuantity: '1000000', rate: '0.75' }),
  price({ id: 'batch', rate: '0.0000001', conditions: { batch: true } }),
  price({
    id: 'routed',
    provider: 'OpenRouter',
    rate: '0.0000001',
    market: { vendorChannel: 'aggregator' },
  }),
  price({ id: 'krw', provider: 'Other', currency: 'KRW' }),
  price({
    id: 'gpu',
    provider: 'Nebius',
    modelId: 'h100',
    dimension: 'gpu_hour',
    rate: '2.95',
    conditions: { billingPeriod: 'hour' },
  }),
]

function reader(prices: readonly PriceRevision[] = PRICES): PublishedPriceReader {
  return {
    currentPublicReleaseId: async () => 'pub-1',
    releasePrices: async (releaseId, dimensions) =>
      releaseId === 'pub-1'
        ? {
            publishedAt: '2026-09-30T00:00:00.000Z',
            prices: prices.filter(({ dimension }) => dimensions.includes(dimension)),
          }
        : null,
  }
}

function store(): ScheduledCheckStore & { records: ScheduledCheckRecord[] } {
  const records: ScheduledCheckRecord[] = []
  return {
    records,
    find: async (checkType, checkedOn) =>
      records.find((item) => item.checkType === checkType && item.checkedOn === checkedOn) ?? null,
    latest: async (checkType: ScheduledCheckType) =>
      records.filter((item) => item.checkType === checkType).at(-1) ?? null,
    save: async (checkType, checkedOn, payload) => {
      if (records.some((item) => item.checkType === checkType && item.checkedOn === checkedOn))
        return false
      records.push({ checkType, checkedOn, payload, createdAt: NOW.toISOString() })
      return true
    },
  }
}

function feed(
  aggregator: AggregatorFeed['aggregator'],
  observations: readonly AggregatorObservation[] | Error,
): AggregatorFeed & { calls: number } {
  const value = {
    aggregator,
    calls: 0,
    fetchObservations: async () => {
      value.calls += 1
      if (observations instanceof Error) throw observations
      return observations
    },
  }
  return value
}

const clock = (time = NOW.getTime()) => ({ now: () => new Date(time).toISOString() })

describe('집계기 교차 검증 예약 실행(2D 7-4)', () => {
  it('현재 공개 릴리스의 1차 단가를 100만 토큰당 USD와 GPU당 시간 가격으로 바꿔 집계기 값과 비교하고, 날짜별 보고서 1건을 저장한다', async () => {
    // Arrange
    const checks = store()
    const litellm = feed('litellm', [
      {
        aggregator: 'litellm',
        provider: 'cerebras',
        model: 'gpt-oss-120b',
        dimension: 'input_token',
        rate: '0.35',
      },
      {
        aggregator: 'litellm',
        provider: 'cerebras',
        model: 'gpt-oss-120b',
        dimension: 'output_token',
        rate: '1.5',
      },
      {
        aggregator: 'litellm',
        provider: 'openrouter',
        model: 'gpt-oss-120b',
        dimension: 'input_token',
        rate: '0.35',
      },
    ])
    const shadeform = feed('shadeform', [
      {
        aggregator: 'shadeform',
        provider: 'nebius',
        model: 'h100',
        dimension: 'gpu_hour',
        rate: '3.093',
      },
    ])
    const failing = feed('models-dev', Object.assign(new Error('x'), { code: 'SOURCE_TIMEOUT' }))
    const check = new RunAggregatorCrossCheck({
      prices: reader(),
      feeds: [litellm, shadeform, failing],
      checks,
      clock: clock(),
    })

    // Act
    const result = await check.execute(NOW, DEADLINE)

    // Assert
    expect(result).toMatchObject({
      checkType: 'aggregator_cross_check',
      outcome: 'executed',
      summary: {
        releaseId: 'pub-1',
        primaryPrices: 3,
        compared: 3,
        warnings: 1,
        references: 0,
        unresolved: 0,
        feeds: [
          { aggregator: 'litellm', status: 'ok', observations: 3 },
          { aggregator: 'shadeform', status: 'ok', observations: 1 },
          { aggregator: 'models-dev', status: 'failed', errorCode: 'SOURCE_TIMEOUT' },
        ],
      },
    })
    expect(checks.records).toHaveLength(1)
    expect(checks.records[0]).toMatchObject({
      checkType: 'aggregator_cross_check',
      checkedOn: '2026-10-01',
      payload: {
        report: {
          warnings: [
            {
              provider: 'Cerebras',
              dimension: 'output_token',
              primaryRate: '0.75',
              aggregatorRate: '1.5',
            },
          ],
        },
      },
    })
  })

  it('같은 날짜의 보고서가 있으면 집계기를 다시 조회하지 않는다', async () => {
    // Arrange
    const checks = store()
    const litellm = feed('litellm', [])
    await checks.save('aggregator_cross_check', '2026-10-01', { summary: { compared: 0 } })
    const check = new RunAggregatorCrossCheck({
      prices: reader(),
      feeds: [litellm],
      checks,
      clock: clock(),
    })

    // Act
    const result = await check.execute(NOW, DEADLINE)

    // Assert
    expect(result.outcome).toBe('already_completed')
    expect(litellm.calls).toBe(0)
  })

  it('모든 집계기가 실패하면 보고서를 저장하지 않아 다음 호출이 다시 시도하고, 남은 시간이 부족하면 시작하지 않는다', async () => {
    // Arrange
    const checks = store()
    const failing = new RunAggregatorCrossCheck({
      prices: reader(),
      feeds: [feed('litellm', new Error('down'))],
      checks,
      clock: clock(),
    })
    const late = new RunAggregatorCrossCheck({
      prices: reader(),
      feeds: [feed('litellm', [])],
      checks,
      clock: clock(DEADLINE.getTime() - SCHEDULED_CHECK_RESERVE_MS + 1),
    })

    // Act
    const failed = await failing.execute(NOW, DEADLINE)
    const notStarted = await late.execute(NOW, DEADLINE)

    // Assert
    expect(failed).toMatchObject({ outcome: 'error', errorCode: 'AGGREGATOR_FEEDS_FAILED' })
    expect(notStarted.outcome).toBe('not_started')
    expect(checks.records).toEqual([])
  })
})

describe('모델 성능 자료 변경 확인 예약 실행(2D 7-4)', () => {
  it('Epoch AI 원문 해시가 번들 최신 스냅숏과 다르면 변경으로 기록하고, 같은 날짜에는 다시 조회하지 않는다', async () => {
    // Arrange
    const checks = store()
    let calls = 0
    const check = new CheckModelPerformanceSource({
      source: {
        fingerprint: async () => {
          calls += 1
          return { sha256: 'b'.repeat(64), bytes: 2_400_000, retrievedAt: NOW.toISOString() }
        },
      },
      bundled: async () => ({ snapshotId: 'epoch-2026-09-30', sha256: 'a'.repeat(64) }),
      checks,
      clock: clock(),
    })

    // Act
    const first = await check.execute(NOW, DEADLINE)
    const second = await check.execute(NOW, DEADLINE)

    // Assert
    expect(first).toEqual({
      checkType: 'model_performance_source',
      outcome: 'executed',
      summary: {
        changed: true,
        bundledSnapshotId: 'epoch-2026-09-30',
        bundledSha256: 'a'.repeat(64),
        sourceSha256: 'b'.repeat(64),
        bytes: 2_400_000,
      },
    })
    expect(second.outcome).toBe('already_completed')
    expect(calls).toBe(1)
  })
})
