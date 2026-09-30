import {
  crossCheckAggregatorPrices,
  type AggregatorObservation,
  type CrossCheckPrice,
} from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { PublishedPriceReader } from '@/application/platform/ports/published-prices'
import type {
  ScheduledCheck,
  ScheduledCheckResultDto,
  ScheduledCheckStore,
} from '@/application/platform/ports/scheduled-checks'
import type { Clock } from '@/application/ports/clock'
import { gpuPriceEntriesOf } from '@/application/reference-data/release-gpu-prices'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { Decimal } from '@/domain/value-objects/decimal'

/** 예약 확인을 시작하는 데 필요한 남은 시간(60초)이다. 집계기 응답은 합계 약 10MB이므로 여유를 둔다. */
export const SCHEDULED_CHECK_RESERVE_MS = 60_000

const MILLION = Decimal.fromInteger(1_000_000)

const errorCodeOf = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : 'INTERNAL_ERROR'

const dateOf = (now: Date) => now.toISOString().slice(0, 10)

function tooLate(clock: Clock, deadline: Date): boolean {
  return new Date(clock.now()).getTime() + SCHEDULED_CHECK_RESERVE_MS > deadline.getTime()
}

/**
 * 교차 검증에 사용하는 1차 단가다. 토큰 단가는 조건 없는 USD 표준 등급 목록가만 100만 토큰당 가격으로 바꾸고, 집계기
 * 경유 가격(OpenRouter)은 1차 값에서 제외한다. GPU 가격은 GPU 가격 목록과 같은 규칙으로 GPU 1개 시간당 온디맨드
 * 가격을 사용한다.
 */
export function primaryPricesOf(
  revisions: readonly PriceRevision[],
  today: string,
): readonly CrossCheckPrice[] {
  const tokens = revisions.flatMap((revision): CrossCheckPrice[] => {
    const { conditions, market } = revision
    if (
      (revision.dimension !== 'input_token' && revision.dimension !== 'output_token') ||
      revision.modelId === null ||
      revision.currency !== 'USD' ||
      Object.keys(conditions).some((key) => key !== 'billingPeriod') ||
      market?.vendorChannel === 'aggregator' ||
      (market?.priceKind ?? 'list') !== 'list' ||
      (market?.serviceTier ?? 'standard') !== 'standard' ||
      (revision.effectiveFrom !== null && revision.effectiveFrom > today) ||
      (revision.effectiveUntil !== null && revision.effectiveUntil <= today)
    )
      return []
    const rate = Decimal.parse(revision.rate)
      .dividedBy(Decimal.parse(revision.unitQuantity))
      .times(MILLION)
    return [
      {
        provider: revision.provider,
        model: revision.modelId,
        dimension: revision.dimension,
        rate: rate.toString(),
      },
    ]
  })
  const gpus = gpuPriceEntriesOf(revisions, { today, asOf: today })
    .filter(({ pricingCondition }) => pricingCondition === 'on_demand')
    .map((entry): CrossCheckPrice => ({
      provider: entry.provider,
      model: entry.hardwareId,
      dimension: 'gpu_hour',
      rate: entry.hourlyPerGpu.toString(),
    }))
  return [...tokens, ...gpus]
}

export interface RunAggregatorCrossCheckDependencies {
  readonly prices: PublishedPriceReader
  readonly feeds: readonly AggregatorFeed[]
  readonly checks: ScheduledCheckStore
  readonly clock: Clock
}

/**
 * 집계기 교차 검증의 예약 실행이다(2D 7-4, L8). 현재 공개 릴리스의 1차 단가와 집계기 값을 비교하고, 날짜별 보고서
 * 1건을 저장한다. 집계기 일부가 실패해도 나머지 집계기로 보고서를 만들고 실패를 기록한다. 반면 모든 집계기가
 * 실패하면 보고서를 저장하지 않으므로, 같은 날짜의 다음 호출이 다시 시도한다. 결과는 발행 후보를 만들지 않으며,
 * 현재 가격 포인터를 바꾸지 않는다.
 */
export class RunAggregatorCrossCheck implements ScheduledCheck {
  readonly checkType = 'aggregator_cross_check'

  constructor(private readonly dependencies: RunAggregatorCrossCheckDependencies) {}

  async execute(now: Date, deadline: Date): Promise<ScheduledCheckResultDto> {
    const { prices, feeds, checks, clock } = this.dependencies
    const date = dateOf(now)
    const existing = await checks.find(this.checkType, date)
    if (existing !== null)
      return {
        checkType: this.checkType,
        outcome: 'already_completed',
        summary: (existing.payload as { summary?: Record<string, unknown> }).summary ?? {},
      }
    if (tooLate(clock, deadline)) return { checkType: this.checkType, outcome: 'not_started' }

    const releaseId = await prices.currentPublicReleaseId()
    const release =
      releaseId === null
        ? null
        : await prices.releasePrices(releaseId, ['input_token', 'output_token', 'gpu_hour'])
    const primary = primaryPricesOf(release?.prices ?? [], date)
    const settled = await Promise.allSettled(feeds.map((feed) => feed.fetchObservations()))
    const observations: AggregatorObservation[] = []
    const feedStatuses = settled.map((result, index) => {
      const aggregator = feeds[index]!.aggregator
      if (result.status === 'rejected')
        return { aggregator, status: 'failed', errorCode: errorCodeOf(result.reason) }
      observations.push(...result.value)
      return { aggregator, status: 'ok', observations: result.value.length }
    })
    if (feeds.length > 0 && feedStatuses.every(({ status }) => status === 'failed'))
      return { checkType: this.checkType, outcome: 'error', errorCode: 'AGGREGATOR_FEEDS_FAILED' }

    const report = crossCheckAggregatorPrices(primary, observations)
    const summary = {
      releaseId: release === null ? null : releaseId,
      primaryPrices: primary.length,
      ...report.counts,
      feeds: feedStatuses,
    }
    const saved = await checks.save(this.checkType, date, { summary, report })
    return { checkType: this.checkType, outcome: saved ? 'executed' : 'already_completed', summary }
  }
}

/** 성능 자료 원문의 지문이다. sha256은 내려받은 압축 파일의 SHA-256이다. */
export interface ModelPerformanceSourceFingerprint {
  readonly sha256: string
  readonly bytes: number
  readonly retrievedAt: string
}

export interface CheckModelPerformanceSourceDependencies {
  readonly source: { fingerprint(): Promise<ModelPerformanceSourceFingerprint> }
  /** 번들 최신 모델 성능 스냅숏의 ID와 원문 SHA-256이다. 확인할 때만 스냅숏을 읽는다. */
  readonly bundled: () => Promise<{ readonly snapshotId: string; readonly sha256: string }>
  readonly checks: ScheduledCheckStore
  readonly clock: Clock
}

/**
 * Epoch AI 성능 자료의 변경 확인 예약 실행이다(2D 7-4). 원문 압축 파일의 SHA-256을 번들 최신 스냅숏의 원문 해시와
 * 비교해, 다르면 변경으로 기록한다. 스냅숏 파일은 관리자가 CLI(pnpm models:snapshot)로 만들고 검토한 뒤 커밋하므로,
 * 예약 실행은 파일을 바꾸지 않고 날짜별 확인 결과 1건만 저장한다.
 */
export class CheckModelPerformanceSource implements ScheduledCheck {
  readonly checkType = 'model_performance_source'

  constructor(private readonly dependencies: CheckModelPerformanceSourceDependencies) {}

  async execute(now: Date, deadline: Date): Promise<ScheduledCheckResultDto> {
    const { source, bundled, checks, clock } = this.dependencies
    const date = dateOf(now)
    const existing = await checks.find(this.checkType, date)
    if (existing !== null)
      return {
        checkType: this.checkType,
        outcome: 'already_completed',
        summary: existing.payload as Record<string, unknown>,
      }
    if (tooLate(clock, deadline)) return { checkType: this.checkType, outcome: 'not_started' }
    let fingerprint: ModelPerformanceSourceFingerprint
    let current: { readonly snapshotId: string; readonly sha256: string }
    try {
      ;[fingerprint, current] = await Promise.all([source.fingerprint(), bundled()])
    } catch (error) {
      return { checkType: this.checkType, outcome: 'error', errorCode: errorCodeOf(error) }
    }
    const summary = {
      changed: fingerprint.sha256 !== current.sha256,
      bundledSnapshotId: current.snapshotId,
      bundledSha256: current.sha256,
      sourceSha256: fingerprint.sha256,
      bytes: fingerprint.bytes,
    }
    const saved = await checks.save(this.checkType, date, summary)
    return { checkType: this.checkType, outcome: saved ? 'executed' : 'already_completed', summary }
  }
}
