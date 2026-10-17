import type { PresentationServiceDefinition } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'

const costs: Readonly<Record<string, string>> = {
  U01: '1000000',
  U02: '1000000',
  U03: '1500000',
  U04: '2000000',
  U05: '1000000',
  U06: '600000',
  U07: '800000',
  U08: '400000',
  U09: '700000',
  U10: '500000',
  U11: '1200000',
  U12: '300000',
}

/** 월간 원시 가정입니다. 집계 수량이며 모델 호출 trace나 실제 청구서가 아닙니다. */
export function createPresentationMonthlyInputs(
  service: PresentationServiceDefinition,
  month: string,
) {
  if (!['2026-07', '2026-08', '2026-09'].includes(month) || !costs[service.key])
    throw new PlatformError('MALFORMED_REQUEST')
  const demand = BigInt(service.monthlyDemand)
  const inputTokensPerCall =
    service.key === 'U03' ? '180000' : service.key === 'U02' ? '12000' : '3000'
  const outputTokensPerCall = service.key === 'U03' ? '8000' : '500'
  const make = (calls: bigint, qualityPercent: bigint, amount: string, minutes: bigint) => ({
    calls: calls.toString(),
    inputTokens: (calls * BigInt(inputTokensPerCall)).toString(),
    outputTokens: (calls * BigInt(outputTokensPerCall)).toString(),
    qualityPassed: ((demand * qualityPercent) / 100n).toString(),
    sloPassed: demand.toString(),
    jointPassed: ((demand * qualityPercent) / 100n).toString(),
    reportedPeriodCost: amount,
    labor: { operator: minutes.toString(), review: (demand * 2n).toString() },
  })
  const planned = make((demand * 11n) / 10n, 95n, costs[service.key]!, demand * 6n)
  const missing = service.key === 'U06' && month === '2026-08'
  const actualCost =
    month === '2026-09' && ['U01', 'U05'].includes(service.key)
      ? '1200000'
      : month === '2026-09' && service.key === 'U02'
        ? '800000'
        : (
            (BigInt(costs[service.key]!) *
              (month === '2026-07' ? 98n : month === '2026-08' ? 105n : 102n)) /
            100n
          ).toString()
  const actual = missing
    ? null
    : make(
        (demand * (month === '2026-07' ? 11n : month === '2026-08' ? 12n : 13n)) / 10n,
        service.key === 'U02' && month === '2026-09' ? 85n : month === '2026-08' ? 94n : 96n,
        actualCost,
        demand * 5n,
      )
  return {
    serviceKey: service.key,
    month,
    demand: demand.toString(),
    inputTokensPerCall,
    outputTokensPerCall,
    planOrigin: {
      basis: 'assumed_historical_input' as const,
      asOf: new Date(Date.parse(`${month}-01T00:00:00+09:00`) - 1).toISOString(),
    },
    costScope: 'reported_model_api_period_cost' as const,
    planned,
    actual,
    correctedCost: service.key === 'U05' && month === '2026-09' ? '1100000' : null,
  }
}
