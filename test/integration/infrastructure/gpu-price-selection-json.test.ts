import { describe, expect, it } from 'vitest'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { buildScenarioModel } from '@/application/scenario/scenario-model'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { createGpuOption } from '@/domain/entities/deployment-option'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { capacityPeriod } from '../../support/builders'
import { priceRevisionInput } from '../../support/price-revision'
import { d, usd } from '../../support/values'

const id = workbookRelease.deploymentOptions.find((option) => option.kind === 'gpu')!.id
function selection() {
  return {
    query: {
      scope: { kind: 'public' },
      modelId: null,
      optionId: id,
      provider: 'GPU provider',
      channel: 'gpu_rental',
      region: null,
      valuationDate: '2026-09-28',
    },
    revisions: [
      priceRevisionInput({
        id: 'published-gpu',
        modelId: null,
        optionId: id,
        provider: 'GPU provider',
        channel: 'gpu_rental',
        dimension: 'gpu_hour',
        rate: '0.5',
        unitQuantity: '1',
        conditions: {
          commitmentMonths: 12,
          upfrontAmount: '120',
          billingPeriod: 'hour',
          gpusPerUnit: 8,
        },
      }),
    ],
  }
}
function read(priceSelection: unknown = selection()) {
  return parseReferenceRelease({
    ...workbookRelease,
    deploymentOptions: workbookRelease.deploymentOptions.map((option) =>
      option.id !== id
        ? option
        : {
            ...option,
            priceSelection,
            gpusPerUnit: { value: '8' },
            acquisition: {
              kind: 'rental',
              billingUnit: 'gpu_hour',
              prices: [
                {
                  pricingCondition: 'reserved_1_year',
                  billedHoursPerMonth: '720',
                  sourceRef: 'calendar-hours',
                },
              ],
            },
          },
    ),
  })
}

describe('GPU 불변 가격 선택의 JSON 연결', () => {
  it('원문 개정과 과금 시간을 JSON·시나리오에서 실제 구성 비용까지 연결한다', () => {
    const release = read()
    const scoped = scopeRelease(release, release.workloadSets[0]!.id)!
    const selected = buildScenarioModel(
      {
        ...createDefaultScenario(scoped),
        pricingCondition: 'reserved_1_year',
      },
      scoped,
    ).options.find((option) => option.id === id)!
    if (selected.kind !== 'gpu') throw new Error('GPU 대안이 필요하다.')
    expect(selected.priceSelection?.revisions[0]!.id).toBe('published-gpu')
    const option = createGpuOption({
      ...selected,
      capacity: {
        headroomFactor: d('1'),
        gpusPerUnit: d('8'),
        throughput: { tokensPerGpuPerMonth: d('1000000000'), source: 'estimated' },
      },
    })
    const result = calculateSelfHostCost(option, [capacityPeriod('P1', '1', '8000000000')])
    expect(result.periods[0]!.total).toEqual({ status: 'calculated', value: usd('480') })
  })

  it('다른 대안의 GPU 가격 선택을 JSON 경계에서 거부한다', () => {
    const selected = selection()
    expect(() =>
      read({ ...selected, query: { ...selected.query, optionId: 'other-gpu' } }),
    ).toThrowError(expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }))
  })
})
