import { describe, expect, it } from 'vitest'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { buildScenarioModel } from '@/application/scenario/scenario-model'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { calculateApiOptionCost } from '@/domain/services/api-cost'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { priceRevisionInput } from '../../support/price-revision'
import { d } from '../../support/values'

const apiId = workbookRelease.deploymentOptions.find((option) => option.kind === 'api')!.id

function selection() {
  return {
    query: {
      scope: { kind: 'public' },
      modelId: 'gpt-4-1',
      optionId: apiId,
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
      conversionRates: [{ revisionId: 'fixed-fx', currency: 'KRW', perUsd: '1400' }],
    },
    revisions: [
      priceRevisionInput({
        id: 'input-revision',
        optionId: apiId,
        rate: '2',
        unitQuantity: '1000000',
      }),
      priceRevisionInput({
        id: 'output-revision',
        optionId: apiId,
        dimension: 'output_token',
        rate: '8',
        unitQuantity: '1000000',
      }),
    ],
  }
}

async function read(priceSelection: unknown = selection()) {
  const document = {
    ...workbookRelease,
    deploymentOptions: workbookRelease.deploymentOptions.map((option) =>
      option.id === apiId ? { ...option, priceSelection } : option,
    ),
  }
  return new JsonReferenceDataRepository([document], document.releaseId).getRelease(
    document.releaseId,
  )
}

describe('릴리스 JSON의 고정 가격 선택과 실제 계산', () => {
  it('대안 A 안에 대안 B의 가격 선택을 넣은 JSON을 거부한다', async () => {
    const selected = selection()
    selected.query.optionId = 'another-api'
    selected.revisions = selected.revisions.map((price) => ({ ...price, optionId: 'another-api' }))
    await expect(read(selected)).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })

  it('원문 개정과 평가일·고정 환율을 시나리오 모델의 실제 API 계산까지 보존한다', async () => {
    const release = await read()
    const scoped = scopeRelease(release, release.workloadSets[0]!.id)!
    const model = buildScenarioModel(createDefaultScenario(scoped), scoped)
    const api = model.options.find((option) => option.id === apiId)!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    expect(api.priceSelection?.query.valuationDate).toBe('2026-09-28')
    expect(api.priceSelection?.query.conversionRates?.[0]!.perUsd.toString()).toBe('1400')
    expect(Object.isFrozen(api.priceSelection?.revisions)).toBe(true)
    const result = calculateApiOptionCost(
      api,
      [
        {
          key: 'work',
          volume: tokenVolume(d('1000000'), d('1000000')),
        },
      ],
      d('1'),
    )
    if (result.total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(result.total.value.amount.toString()).toBe('10')
  })

  it('원화 원문 가격은 고정한 환율 개정으로 USD 계산에 적용한다', async () => {
    const selected = selection()
    selected.revisions[0] = {
      ...selected.revisions[0]!,
      currency: 'KRW',
      rate: '5600',
      conversionFxRevisionId: 'fixed-fx',
    }
    const release = await read(selected)
    const scoped = scopeRelease(release, release.workloadSets[0]!.id)!
    const api = buildScenarioModel(createDefaultScenario(scoped), scoped).options.find(
      (option) => option.id === apiId,
    )!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    const result = calculateApiOptionCost(
      api,
      [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')) }],
      d('1'),
    )
    if (result.total.status !== 'calculated') throw new Error('산정 값이 필요하다.')
    expect(result.total.value.amount.toString()).toBe('12')
    expect(result.usageCosts[0]!.calculation.evidence.inputs).toContainEqual({
      name: 'conversionFxRevisionId',
      value: 'fixed-fx',
      sourceRef: 'input-revision',
    })
  })

  it('자정에 종료되는 UTC 원문 조건을 읽고 계산에서는 시간 분포 미확인으로 유지한다', async () => {
    const selected = selection()
    selected.revisions[0] = {
      ...selected.revisions[0]!,
      conditions: { utcWindows: [{ weekdays: [1], startMinute: 1380, endMinute: 0, priority: 1 }] },
    }
    const release = await read(selected)
    const scoped = scopeRelease(release, release.workloadSets[0]!.id)!
    const api = buildScenarioModel(createDefaultScenario(scoped), scoped).options.find(
      (option) => option.id === apiId,
    )!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    const result = calculateApiOptionCost(
      api,
      [{ key: 'work', volume: tokenVolume(d('1000000'), d('1000000')) }],
      d('1'),
    )
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it.each([
    { conditions: { guessedDiscount: '0.5' } },
    { conditions: { contextTokens: { from: 200000, until: 100000 } } },
    { rate: '-1' },
    { effectiveFrom: '2026-02-30' },
    { evidenceIds: [] },
  ])('검증하지 못한 원문 가격 개정 %j를 정적 단가로 대체하지 않고 거부한다', async (override) => {
    const selected = selection()
    const revisions = [{ ...selected.revisions[0]!, ...override }, selected.revisions[1]!]
    await expect(read({ ...selected, revisions })).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  })
})
