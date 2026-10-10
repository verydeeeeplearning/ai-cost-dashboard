import type { LaborCostInput } from '@/domain/enterprise/labor-cost-reference'
import type { DecisionFxReference } from '@/domain/enterprise/decision-currency-conversion'
export const referencePeriod = {
  start: '2025-01-01T00:00:00+09:00',
  end: '2026-01-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
export const costPeriod = {
  start: '2026-10-01T00:00:00+09:00',
  end: '2026-11-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
export const population = {
  occupation: 'customer-support',
  industry: 'retail',
  companySize: '100-299',
  region: 'KR',
}
/** 모든 임금·부담률은 산술 시험용 합성 자료입니다. */
export function laborInput(): LaborCostInput {
  return {
    roleId: 'support',
    period: costPeriod,
    minutes: '120',
    timeBasis: 'paid',
    population,
    syntheticDependency: true,
    selectionPolicy: {
      id: 'labor-selection-1',
      contentHash: 'a'.repeat(64),
      sourceRef: 'synthetic://selection/1',
      reason: '가상 업무의 직무·산업·규모에 맞춘 기준입니다.',
    },
    reference: {
      id: 'wage-2025',
      contentHash: 'b'.repeat(64),
      sourceRef: 'synthetic://wage/2025',
      sourcePeriod: referencePeriod,
      currency: 'KRW',
      population,
      unit: 'month',
      timeBasis: 'paid',
      payComponents: ['regular', 'bonus'],
      employerBurden: 'excluded',
      syntheticDependency: true,
      values: { low: null, base: '3200000', high: null },
      rangeBasis: null,
      monthlyHours: {
        value: '160',
        timeBasis: 'paid',
        sourcePeriod: referencePeriod,
        sourceRef: 'synthetic://hours/2025',
      },
    },
    burdenPolicy: {
      id: 'burden-1',
      contentHash: 'c'.repeat(64),
      sourceRef: 'synthetic://burden/1',
      rate: '0.25',
    },
    timeConversion: null,
  }
}
export function fxReference(): DecisionFxReference {
  return {
    id: 'usd-krw-fixed',
    contentHash: 'd'.repeat(64),
    sourceRef: 'synthetic://fx/1',
    asOf: '2026-09-25',
    from: 'USD',
    to: 'KRW',
    baseUnits: '1',
    quoteAmount: '1400',
    syntheticDependency: true,
  }
}
