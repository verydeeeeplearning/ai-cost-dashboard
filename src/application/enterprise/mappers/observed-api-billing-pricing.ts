import { PlatformError } from '@/application/platform/platform-errors'
import type { TokenPricing } from '@/domain/entities/deployment-option'
import type { PublicEconomicCalculationInput } from '../ports/public-economic-references'
import { Decimal } from '@/domain/value-objects/decimal'
import { observedApiTokenPricing } from './observed-api-token-pricing'

type Snapshot = Extract<PublicEconomicCalculationInput, { kind: 'api_price' }>
export interface ObservedApiBillingPrices {
  readonly policy: 'observed_snapshot/1'
  readonly input: Snapshot
  readonly output: Snapshot
  readonly cache?: {
    readonly read: Snapshot
    readonly write: Snapshot
    readonly ttlSeconds: number
  }
  readonly batch?: { readonly input: Snapshot; readonly output: Snapshot }
}

/** 고정 단가의 차원·채널·과금 조건만 변환합니다. 현재 권리와 사용량은 호출자가 확인합니다. */
export function observedApiBillingPricing(value: ObservedApiBillingPrices): TokenPricing {
  if (value.cache && value.batch)
    throw new PlatformError('VALIDATION_REQUIRED', 'JOINT_CACHE_BATCH_PRICE_NOT_CAPTURED')
  const base = value.input
  const requirePrice = (
    item: Snapshot,
    dimension: Snapshot['price']['dimension'],
    batch: boolean,
    ttl?: number,
  ) => {
    const price = item.price
    const expected = { batch, ...(ttl === undefined ? {} : { cacheTtlSeconds: ttl }) }
    if (
      value.policy !== 'observed_snapshot/1' ||
      item.assumption.policy !== value.policy ||
      item.assumption.effectivePeriod !== null ||
      item.assumption.observedAt !== base.assumption.observedAt ||
      item.assumption.retrievedAt !== base.assumption.retrievedAt ||
      item.fixed.revisionId !== base.fixed.revisionId ||
      item.fixed.normalizedHash !== base.fixed.normalizedHash ||
      price.dimension !== dimension ||
      price.scope.kind !== 'public' ||
      price.modelId !== base.price.modelId ||
      price.optionId !== base.price.optionId ||
      price.provider !== base.price.provider ||
      price.channel !== base.price.channel ||
      price.region !== base.price.region ||
      price.currency !== base.price.currency ||
      price.unitQuantity !== '1000000' ||
      price.effectiveDateStatus !== 'unknown' ||
      price.effectiveFrom !== null ||
      price.effectiveUntil !== null ||
      Object.keys(price.conditions).some((key) => !Object.hasOwn(expected, key)) ||
      Object.entries(expected).some(([key, condition]) =>
        key === 'batch'
          ? (price.conditions.batch ?? false) !== condition
          : price.conditions.cacheTtlSeconds !== condition,
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  requirePrice(value.input, 'input_token', false)
  requirePrice(value.output, 'output_token', false)
  const pricing = observedApiTokenPricing(value.input, value.output, value.policy)
  if (value.cache) {
    if (!Number.isSafeInteger(value.cache.ttlSeconds) || value.cache.ttlSeconds <= 0)
      throw new PlatformError('VALIDATION_FAILED')
    requirePrice(value.cache.read, 'cache_read', false)
    requirePrice(value.cache.write, 'cache_write', false, value.cache.ttlSeconds)
  }
  if (value.batch) {
    requirePrice(value.batch.input, 'input_token', true)
    requirePrice(value.batch.output, 'output_token', true)
  }
  return {
    ...pricing,
    ...(value.cache
      ? {
          cache: {
            readPerMillion: Decimal.parse(value.cache.read.price.rate),
            writePerMillion: Decimal.parse(value.cache.write.price.rate),
            sourceRef: `${value.cache.read.price.id}|${value.cache.write.price.id}|${value.policy}`,
          },
        }
      : {}),
    ...(value.batch
      ? {
          batch: {
            kind: 'prices',
            inputPerMillion: Decimal.parse(value.batch.input.price.rate),
            outputPerMillion: Decimal.parse(value.batch.output.price.rate),
            sourceRef: `${value.batch.input.price.id}|${value.batch.output.price.id}|${value.policy}`,
          },
        }
      : {}),
  }
}
