import type {
  KoreanElectricityInput,
  KoreanElectricityTariff,
} from '@/domain/enterprise/korean-electricity-cost'

export const electricityPeriod = {
  start: '2026-10-01T00:00:00+09:00',
  end: '2026-10-02T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
export function electricityTariff(): KoreanElectricityTariff {
  return {
    id: 'synthetic-tariff-a',
    contentHash: 'a'.repeat(64),
    sourceRef: 'synthetic://electricity-arithmetic/1',
    syntheticDependency: true,
    profile: {
      country: 'KR',
      region: 'mainland',
      contractType: 'general-b',
      voltage: 'high-a',
      option: 'II',
    },
    effectivePeriod: { ...electricityPeriod, end: '2026-11-01T00:00:00+09:00' },
    basicKrwPerKw: '10',
    bands: [
      {
        id: 'off-peak',
        season: 'fixture-autumn',
        months: [10],
        days: ['weekday', 'saturday', 'sunday', 'holiday'],
        startMinute: 0,
        endMinute: 720,
        krwPerKwh: '100',
      },
      {
        id: 'peak',
        season: 'fixture-autumn',
        months: [10],
        days: ['weekday', 'saturday', 'sunday', 'holiday'],
        startMinute: 720,
        endMinute: 1440,
        krwPerKwh: '200',
      },
    ],
    adjustments: [{ id: 'fixture-fuel', krwPerKwh: '5', includedInEnergyRate: false }],
    unsupportedRules: [],
  }
}
/** 산술 시험용 요금이며 실제 한전 요금표가 아닙니다. */
export function electricityInput(): KoreanElectricityInput {
  return {
    period: electricityPeriod,
    powerInSupplierPrice: 'excluded',
    supply: 'kepco_reference',
    syntheticDependency: true,
    profile: { ...electricityTariff().profile, applicability: 'assumed' },
    calendar: {
      id: 'synthetic-calendar',
      contentHash: 'c'.repeat(64),
      period: { ...electricityPeriod, end: '2026-11-01T00:00:00+09:00' },
      holidays: [],
    },
    tariffs: [electricityTariff()],
    energy: [
      {
        id: 'meter-1',
        period: electricityPeriod,
        sourceRef: 'synthetic://it-meter/1',
        boundary: 'it',
        pue: '1.5',
        reading: { kind: 'average_kw', value: '10', basis: 'load_curve_estimate' },
        distribution: 'uniform_assumption',
      },
    ],
    basicCharges: [
      {
        id: 'billing-cycle-1',
        period: electricityPeriod,
        tariffId: 'synthetic-tariff-a',
        billingDemandKw: '100',
        contractPowerKw: '200',
        billedMonths: '1',
        allocationShare: '0.5',
        sourceRef: 'synthetic://billing-demand/1',
      },
    ],
    invoicePolicy: {
      id: 'synthetic-invoice-policy',
      contentHash: 'd'.repeat(64),
      effectivePeriod: { ...electricityPeriod, end: '2026-11-01T00:00:00+09:00' },
      taxes: [
        {
          id: 'fixture-tax',
          rate: '0.1',
          basis: ['basic', 'energy', 'adjustments'],
          rounding: { mode: 'none' },
        },
      ],
      rounding: { mode: 'none' },
    },
  }
}
