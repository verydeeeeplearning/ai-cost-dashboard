import { describe, expect, it } from 'vitest'
import {
  projectSupplyChainDomesticCosts,
  type SupplyChainDomesticCostInput,
} from '@/application/enterprise/supply-chain-domestic-costs'
import { electricityInput } from '../../../support/korean-electricity'
import { laborInput, fxReference, costPeriod } from '../../../support/labor-and-fx'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { CapitalPlanRevision } from '@/domain/enterprise/investment-plan-revisions'

const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'demo' as const,
}
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'fixture-v1',
    applicabilityRevisionId: 'case-v1',
  },
]
const money = (amount: string, currency = 'KRW') => Money.of(Decimal.parse(amount), currency)
const cost = (amount: string, currency = 'KRW') => ({
  status: 'calculated' as const,
  value: money(amount, currency),
})
const input = (
  changes: Partial<SupplyChainDomesticCostInput> = {},
): SupplyChainDomesticCostInput => ({
  scope,
  period: costPeriod,
  reportingCurrency: 'KRW',
  asOf: '2026-09-25',
  fxReferences: [fxReference()],
  fxEvidenceRefs: evidence,
  electricity: null,
  fixedComponents: [],
  labor: [],
  gpu: null,
  capital: null,
  ...changes,
})
const gpu = (period = costPeriod) => ({
  id: 'gpu-rental',
  evidenceRefs: evidence,
  unitPrice: '20',
  inclusion: 'additional' as const,
  input: {
    period,
    instanceCount: '2',
    billedHoursPerInstance: '1',
    gpusPerInstance: 8,
    billingUnit: 'instance_hour' as const,
    electricityPricing: 'not_separately_priced' as const,
    syntheticDependency: true,
  },
})

describe('등록 공급 구성의 국내 원가와 별도 현금', () => {
  it('V04의 2개 인스턴스·16물리칩 임대는 40USD이며 GPU 수를 다시 곱하지 않습니다', () => {
    const result = projectSupplyChainDomesticCosts(input({ gpu: gpu() }))
    expect(result.originalTotals.USD).toEqual(cost('40', 'USD'))
    expect(result.components[0]?.cost).toEqual(cost('56000'))
    expect(result.components[0]?.costBasis).toBe('period_cost')
    expect(result.initialCash).toBeNull()
  })

  it('임대 포함 전력은 별도 원가에 포함하지 않고 원 입력을 보존합니다', () => {
    const power = { ...electricityInput(), powerInSupplierPrice: 'included' as const }
    const request = input({
      period: power.period,
      gpu: gpu(power.period),
      electricity: { id: 'power', input: power, evidenceRefs: evidence, costScope: 'full_invoice' },
    })
    const before = JSON.stringify(request)
    const result = projectSupplyChainDomesticCosts(request)
    expect(result.components.find((row) => row.id === 'power')).toMatchObject({
      inclusion: 'included',
      cost: { status: 'not_applicable', reasonCode: 'POWER_ALREADY_INCLUDED' },
    })
    expect(result.originalTotals.USD).toEqual(cost('40', 'USD'))
    expect(JSON.stringify(request)).toBe(before)
  })

  it('전력 추가 금지 임대와 별도 전력 청구를 같은 공급안으로 확정하지 않습니다', () => {
    const power = electricityInput()
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({
          period: power.period,
          gpu: gpu(power.period),
          electricity: {
            id: 'power',
            input: power,
            evidenceRefs: evidence,
            costScope: 'full_invoice',
          },
        }),
      ),
    ).toThrow()
  })

  it('물리 인스턴스 수를 소수로 입력하거나 같은 원가 ID를 중복 연결하지 않습니다', () => {
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({ gpu: { ...gpu(), input: { ...gpu().input, instanceCount: '1.5' } } }),
      ),
    ).toThrow()
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({
          fixedComponents: [0, 1].map(() => ({
            id: 'duplicate',
            period: costPeriod,
            costBasis: 'period_cost',
            inclusion: 'additional',
            cost: cost('500'),
            currency: 'KRW',
            evidenceRefs: evidence,
          })),
        }),
      ),
    ).toThrow()
  })

  it('요금 일부가 없으면 알려진 에너지 부분합과 전체 요금 미확인을 유지합니다', () => {
    const power = { ...electricityInput(), basicCharges: [], invoicePolicy: null }
    const result = projectSupplyChainDomesticCosts(
      input({
        period: power.period,
        electricity: {
          id: 'power',
          input: power,
          evidenceRefs: evidence,
          costScope: 'full_invoice',
        },
      }),
    )
    expect(result.components[0]?.cost).toMatchObject({
      status: 'unknown',
      knownPartial: money('55800'),
    })
    expect(result.originalTotals.KRW).toMatchObject({ status: 'unknown' })
  })

  it('V04의 2개 replica IT14kW·PUE1.2는 16.8kWh의 1680원 부분합입니다', () => {
    const base = electricityInput()
    const period = { ...base.period, end: '2026-10-01T01:00:00+09:00' }
    const power = {
      ...base,
      period,
      basicCharges: [],
      invoicePolicy: null,
      tariffs: base.tariffs.map((tariff) => ({
        ...tariff,
        adjustments: [],
        bands: tariff.bands.map((band) => ({ ...band, krwPerKwh: '100' })),
      })),
      energy: [
        {
          ...base.energy[0]!,
          period,
          pue: '1.2',
          reading: {
            kind: 'average_kw' as const,
            value: '14',
            basis: 'load_curve_estimate' as const,
          },
        },
      ],
    }
    const result = projectSupplyChainDomesticCosts(
      input({
        period,
        electricity: {
          id: 'power',
          input: power,
          evidenceRefs: evidence,
          costScope: 'full_invoice',
        },
      }),
    )
    expect(result.components[0]?.cost).toMatchObject({
      status: 'unknown',
      knownPartial: money('1680'),
    })
  })

  it('E09의 IT2kW에 PUE1.5를 한 번 적용하고 요금과 시설 경계를 구분합니다', () => {
    const base = electricityInput()
    const period = { ...base.period, end: '2026-10-01T10:00:00+09:00' }
    const power = {
      ...base,
      period,
      tariffs: base.tariffs.map((tariff) => ({
        ...tariff,
        adjustments: [],
        bands: tariff.bands.map((band, index) => ({
          ...band,
          startMinute: index === 0 ? 0 : 300,
          endMinute: index === 0 ? 300 : 1440,
        })),
      })),
      energy: [
        {
          ...base.energy[0]!,
          period,
          reading: {
            kind: 'average_kw' as const,
            value: '2',
            basis: 'load_curve_estimate' as const,
          },
        },
      ],
      basicCharges: [],
      invoicePolicy: null,
    }
    const fixedComponents = [
      ['basic', '1000'],
      ['fixed-adjustment', '500'],
      ['invoice-vat', '600'],
      ['invoice-fund', '120'],
    ].map(([id, amount]) => ({
      id: id!,
      period,
      costBasis: 'period_cost' as const,
      inclusion: 'additional' as const,
      cost: cost(amount!),
      currency: 'KRW',
      evidenceRefs: evidence,
    }))
    const result = projectSupplyChainDomesticCosts(
      input({
        period,
        fixedComponents,
        electricity: {
          id: 'power',
          input: power,
          evidenceRefs: evidence,
          costScope: 'energy_only',
        },
      }),
    )
    expect(result.components.find((row) => row.id === 'power')?.cost).toEqual(cost('4500'))
    expect(result.originalTotals.KRW).toEqual(cost('6720'))
    const doubled = projectSupplyChainDomesticCosts(
      input({
        period,
        fixedComponents,
        electricity: {
          id: 'power',
          input: {
            ...power,
            energy: [{ ...power.energy[0]!, reading: { ...power.energy[0]!.reading, value: '4' } }],
          },
          evidenceRefs: evidence,
          costScope: 'energy_only',
        },
      }),
    )
    expect(doubled.components.find((row) => row.id === 'power')?.cost).toEqual(cost('9000'))
    expect(doubled.components.find((row) => row.id === 'fixed-adjustment')?.cost).toEqual(
      cost('500'),
    )
    const facility = {
      ...power,
      energy: [
        {
          ...power.energy[0]!,
          boundary: 'facility' as const,
          reading: { kind: 'kwh' as const, value: '30', basis: 'estimated' as const },
          pue: null,
        },
      ],
    }
    expect(
      projectSupplyChainDomesticCosts(
        input({
          period,
          fixedComponents,
          electricity: {
            id: 'power',
            input: facility,
            evidenceRefs: evidence,
            costScope: 'energy_only',
          },
        }),
      ).originalTotals.KRW,
    ).toEqual(cost('6720'))
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({
          period,
          electricity: {
            id: 'power',
            input: { ...facility, energy: [{ ...facility.energy[0]!, pue: '1.5' }] },
            evidenceRefs: evidence,
            costScope: 'energy_only',
          },
        }),
      ),
    ).toThrow()
  })

  it('같은 날짜·방향 FX만 적용하고 부재 시 원통화와 국내 임금 비용을 보존합니다', () => {
    const request = input({
      gpu: { ...gpu(), unitPrice: '5' },
      labor: [
        { id: 'labor', input: laborInput(), evidenceRefs: evidence, inclusion: 'additional' },
      ],
    })
    const converted = projectSupplyChainDomesticCosts(request)
    expect(converted.originalTotals.USD).toEqual(cost('10', 'USD'))
    expect(converted.components.find((row) => row.id === 'gpu-rental')?.cost).toEqual(cost('14000'))
    for (const fx of [
      [],
      [{ ...fxReference(), asOf: '2026-09-24' }],
      [{ ...fxReference(), from: 'KRW', to: 'USD' }],
    ]) {
      const result = projectSupplyChainDomesticCosts({ ...request, fxReferences: fx })
      expect(result.components.find((row) => row.id === 'gpu-rental')?.cost.status).toBe('unknown')
      expect(result.originalTotals.USD).toEqual(cost('10', 'USD'))
      expect(result.components.find((row) => row.id === 'labor')?.cost).toEqual(cost('50000'))
    }
  })

  it('공개 임금에 이미 포함된 부담을 다시 가산하지 않고 미확인 부담을 0으로 채우지 않습니다', () => {
    const base = laborInput()
    const estimate = (employerBurden: 'included' | 'unknown') =>
      projectSupplyChainDomesticCosts(
        input({
          labor: [
            {
              id: 'labor',
              input: { ...base, reference: { ...base.reference, employerBurden } },
              evidenceRefs: evidence,
              inclusion: 'additional',
            },
          ],
        }),
      ).components[0]?.cost
    expect(estimate('included')).toEqual(cost('40000'))
    expect(estimate('unknown')).toMatchObject({ status: 'unknown', knownPartial: money('40000') })
  })

  it('다른 기간이나 조직의 고정 원가·근거를 같은 공급 비교로 연결하지 않습니다', () => {
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({
          electricity: {
            id: 'power',
            input: electricityInput(),
            evidenceRefs: evidence,
            costScope: 'full_invoice',
          },
        }),
      ),
    ).toThrow()
    expect(() =>
      projectSupplyChainDomesticCosts(
        input({
          gpu: {
            ...gpu(),
            evidenceRefs: [
              {
                scope: 'organization',
                dataType: 'synthetic_fixture',
                organizationId: '00000000-0000-4000-8000-000000000002',
                dataMode: 'demo',
                revisionId: '00000000-0000-4000-8000-000000000003',
                applicabilityRevisionId: '00000000-0000-4000-8000-000000000004',
              },
            ],
          },
        }),
      ),
    ).toThrow()
  })

  it('장비 1개월 관리 원가와 초기 지급은 별도 값이며 합산하지 않습니다', () => {
    const id = '00000000-0000-4000-8000-000000000010'
    const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
    const capital: CapitalPlanRevision = {
      ...scope,
      id,
      entityId: '00000000-0000-4000-8000-000000000011',
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'a'.repeat(64),
      createdAt: period.start,
      createdBy: '00000000-0000-4000-8000-000000000012',
      name: '합성 장비 계획',
      period,
      recognitionMonths: 1,
      managementPolicy: 'straight_line_management',
      payments: [],
      quotedSale: null,
      plan: {
        ...scope,
        kind: 'purchase',
        revision: { entityId: '00000000-0000-4000-8000-000000000011', revisionId: id },
        startsAt: period.start,
        confidence: 'hypothesis',
        evidence,
        monthlyOperatingCost: money('0'),
        purchasePrice: money('1200'),
        lifeMonths: 12,
        residualValue: money('0'),
      },
    }
    const result = projectSupplyChainDomesticCosts(
      input({ period, capital: { ...capital, costInclusion: 'additional' } }),
    )
    expect(result.components.find((row) => row.id === id)?.cost).toEqual(cost('100'))
    expect(result.initialCash).toMatchObject({ cost: cost('1200'), period })
    expect(result.originalTotals.KRW).toEqual(cost('100'))
    const alreadyIncluded = projectSupplyChainDomesticCosts(
      input({ period, capital: { ...capital, costInclusion: 'included' } }),
    )
    expect(alreadyIncluded.components.find((row) => row.id === id)?.inclusion).toBe('included')
    expect(alreadyIncluded.initialCash?.cost).toEqual(cost('1200'))
  })
})
