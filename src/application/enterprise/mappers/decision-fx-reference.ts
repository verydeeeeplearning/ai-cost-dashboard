import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterprisePublicReference } from '@/application/enterprise/ports/public-evidence-reader'
import type { DecisionFxReference } from '@/domain/enterprise/decision-currency-conversion'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { isCurrencyCode } from '@/domain/value-objects/money'

/** 기존 고정 번들의 수치·기준일을 옮깁니다. 미확인 사용권을 확인 상태로 바꾸지 않습니다. */
export function decisionFxReferenceFromPublicReference(
  source: EnterprisePublicReference,
): DecisionFxReference {
  const from = source.conditions.baseCurrency,
    to = source.conditions.quoteCurrency,
    rate = source.values.rate
  if (
    source.kind !== 'exchange_rate' ||
    source.sourceKind !== 'public_statistics' ||
    source.syntheticDependency !== false ||
    source.conditions.unit !== 'quote_currency_per_base_currency' ||
    typeof from !== 'string' ||
    typeof to !== 'string' ||
    !isCurrencyCode(from) ||
    !isCurrencyCode(to) ||
    from === to ||
    typeof rate !== 'string' ||
    !parseEnterpriseDecimal(rate, 'rate').isPositive() ||
    !isCatalogDate(source.asOf) ||
    !/^[a-f0-9]{64}$/.test(source.normalizedHash)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    id: `${source.revisionId}:${source.itemId}`,
    contentHash: source.normalizedHash,
    sourceRef: source.sourceLocation,
    asOf: source.asOf,
    from,
    to,
    baseUnits: '1',
    quoteAmount: rate,
    syntheticDependency: false,
  }
}
