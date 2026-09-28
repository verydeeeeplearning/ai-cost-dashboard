import { evidenceInput, type EvidenceInput } from '@/domain/value-objects/evidence'
import type { PriceQuery, PriceResolution } from './resolve-price'

/** 원문 단위와 고정 환율은 API·GPU 계산에 같은 근거로 기록한다. */
export function priceEvidenceInputs(
  resolved: Extract<PriceResolution, { readonly status: 'resolved' }>,
  query: Pick<PriceQuery, 'conversionRates'>,
): EvidenceInput[] {
  const { price } = resolved
  const unit =
    price.dimension === 'seat_month'
      ? 'seat-months'
      : price.dimension === 'request'
        ? 'requests'
        : price.dimension === 'purchase'
          ? price.conditions.gpusPerUnit === undefined
            ? 'GPUs'
            : 'units'
          : price.dimension.startsWith('gpu_')
            ? (price.conditions.gpusPerUnit === undefined ? 'GPU-' : 'unit-') +
              (price.dimension === 'gpu_hour' ? 'hours' : 'months')
            : 'tokens'
  const inputs = [
    evidenceInput('priceRevisionId', price.id, undefined, price.id),
    evidenceInput('nativeRate', price.rate, price.currency, price.id),
    evidenceInput('nativeUnitQuantity', price.unitQuantity, unit, price.id),
  ]
  if (price.conversionFxRevisionId !== null) {
    const rate = query.conversionRates?.find(
      (item) =>
        item.revisionId === price.conversionFxRevisionId && item.currency === price.currency,
    )
    inputs.push(
      evidenceInput('conversionFxRevisionId', price.conversionFxRevisionId, undefined, price.id),
      evidenceInput(
        'nativeCurrencyPerUsd',
        rate?.perUsd ?? null,
        price.currency + '/USD',
        price.conversionFxRevisionId,
      ),
    )
  }
  if (resolved.usedPublicFallback)
    inputs.push(evidenceInput('publicFallback', price.id, undefined, price.id))
  return inputs
}
