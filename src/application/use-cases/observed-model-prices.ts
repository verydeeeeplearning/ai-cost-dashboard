import type { ObservedModelPriceDto } from '@/application/dtos/model-catalog'
import type { PriceObservation } from '@/application/reference-data/price-observations'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { pricePerQuantity } from '@/domain/platform/catalog/price-revision'

/** 같은 모델·판매 경로·조건·기간의 단가만 연결한다. 없는 항목은 0으로 생성하지 않는다. */
export function observedModelPrices(
  observations: readonly PriceObservation[],
  modelId: string,
): readonly ObservedModelPriceDto[] {
  const groups = new Map<string, PriceObservation[]>()
  for (const observation of observations) {
    const p = observation.price
    if (p.modelId !== modelId || !['input_token', 'output_token'].includes(p.dimension)) continue
    const key = canonicalJson({
      optionId: p.optionId,
      provider: p.provider,
      channel: p.channel,
      region: p.region,
      currency: p.currency,
      conditions: p.conditions,
      market: p.market ?? null,
      effectiveFrom: p.effectiveFrom,
      effectiveUntil: p.effectiveUntil,
      effectiveDateStatus: p.effectiveDateStatus,
      scope: p.scope,
    })
    const group = groups.get(key) ?? []
    group.push(observation)
    groups.set(key, group)
  }
  return [...groups.values()].flatMap((group) => {
    const inputs = group.filter((row) => row.price.dimension === 'input_token')
    const outputs = group.filter((row) => row.price.dimension === 'output_token')
    // 같은 조건에 단가가 여러 개면 대응을 추정하지 않고 각각 부분 기록으로 표시한다.
    const pairs = inputs.length > 1 || outputs.length > 1 ? group.map((row) => [row]) : [group]
    return pairs.map((rows) => {
      const first = rows[0]!.price
      const input = rows.find((row) => row.price.dimension === 'input_token')?.price
      const output = rows.find((row) => row.price.dimension === 'output_token')?.price
      const evidence = rows.flatMap((row) => row.evidence)
      return {
        provider: first.provider,
        channel: first.channel,
        region: first.region,
        conditions: first.conditions,
        ...(input === undefined
          ? {}
          : {
              inputPerMillion: {
                amount: pricePerQuantity(input, '1000000').toString(),
                currency: input.currency,
              },
            }),
        ...(output === undefined
          ? {}
          : {
              outputPerMillion: {
                amount: pricePerQuantity(output, '1000000').toString(),
                currency: output.currency,
              },
            }),
        priceRevisionIds: rows.map((row) => row.price.id),
        sourceUrls: [...new Set(evidence.map((row) => row.sourceUrl))],
        observedAt:
          evidence
            .map((row) => row.observedAt)
            .toSorted()
            .at(-1) ?? null,
        effectiveFrom: first.effectiveFrom,
        effectiveUntil: first.effectiveUntil,
        effectiveDateStatus: first.effectiveDateStatus,
      }
    })
  })
}
