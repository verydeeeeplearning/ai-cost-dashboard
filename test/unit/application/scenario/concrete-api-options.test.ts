import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { buildScenarioModel, releaseOptionsAt } from '@/application/scenario/scenario-model'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import { validateScenarioFields } from '@/application/scenario/scenario-validation'
import { createApiOption } from '@/domain/entities/deployment-option'
import { calculateApiOptionCost } from '@/domain/services/api-cost'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { apiOptionProps } from '../../../support/builders'
import { syntheticRelease, syntheticScenario } from '../../../support/application'
import { priceRevisionInput } from '../../../support/price-revision'
import { d } from '../../../support/values'

const query = {
  scope: { kind: 'public' as const },
  modelId: 'alpha',
  optionId: 'api-balanced',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  valuationDate: '2026-10-02',
}
const price = (
  id: string,
  provider: string,
  dimension: PriceRevision['dimension'],
  rate: string,
  conditions: PriceRevision['conditions'] = {},
) =>
  priceRevisionInput({
    ...query,
    id,
    provider,
    dimension,
    rate,
    unitQuantity: '1000000',
    conditions,
  })
function releaseWithPrices(
  revisions = [
    price('base-input', 'OpenAI', 'input_token', '1'),
    price('base-output', 'OpenAI', 'output_token', '2'),
    price('groq-input', 'Groq', 'input_token', '0.05'),
    price('groq-output', 'Groq', 'output_token', '0.2'),
  ],
) {
  const release = syntheticRelease()
  return {
    ...release,
    options: release.options.map((row) =>
      row.kind === 'api' && row.id === 'api-balanced'
        ? { ...row, priceSelection: { query, revisions } }
        : row,
    ),
  }
}
function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return syntheticScenario({
    schemaVersion: 6,
    apiOptions: [{ id: 'api-alpha-groq', modelId: 'alpha', sourceOptionId: 'api-balanced' }],
    selection: {
      ...syntheticScenario().selection,
      chat: 'api-alpha-groq',
      analysis: 'api-balanced',
    },
    baselineSelection: {
      ...syntheticScenario().selection,
      chat: 'api-balanced',
      analysis: 'api-balanced',
    },
    references: {
      publicReleaseId: 'synthetic-release',
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-02',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      vendorPriceSelections: [{ optionId: 'api-alpha-groq', priceRevisionId: 'groq-input' }],
    },
    ...overrides,
  })
}

describe('구체 API 대안과 원래 가격 소유자의 결합', () => {
  it('업무 A만 개별 가격으로 바꾸고 업무 B·기준 조합·원본 가격 ID는 유지한다', () => {
    const original = input(),
      release = releaseWithPrices()
    expect(validateScenarioFields(original, release)).toEqual([])
    const model = buildScenarioModel(original, release)
    const actual = model.options.find((row) => row.id === 'api-alpha-groq')
    expect(actual).toMatchObject({
      kind: 'api',
      modelId: 'alpha',
      sourceOptionId: 'api-balanced',
      priceSelection: { query: { optionId: 'api-balanced', provider: 'Groq' } },
    })
    if (actual?.kind !== 'api') throw new Error('구체 대안이 없다.')
    expect(actual.priceSelection?.revisions.map((row) => row.optionId)).toEqual([
      'api-balanced',
      'api-balanced',
      'api-balanced',
      'api-balanced',
    ])
    const selected = evaluateMix(model, original.selection),
      baseline = evaluateMix(model, original.baselineSelection)
    const amounts = (result: typeof selected) =>
      result.result.periods[0]!.workloads.map((row) => [
        row.workloadId,
        row.cost.status === 'calculated' ? row.cost.value.amount.toString() : row.cost.status,
      ])
    expect(amounts(selected)).toContainEqual(['chat', '300'])
    expect(amounts(baseline)).toContainEqual(['chat', '3600'])
    expect(amounts(selected).find(([id]) => id === 'analysis')).toEqual(
      amounts(baseline).find(([id]) => id === 'analysis'),
    )
    expect(original.baselineSelection.chat).toBe('api-balanced')
    expect(release.options.find((row) => row.id === 'api-balanced')).toMatchObject({
      priceSelection: { query: { provider: 'OpenAI' } },
    })
    expect(
      releaseOptionsAt(original, release, 'reserved_1_year').some((row) => row.id === actual.id),
    ).toBe(true)
  })

  it.each([
    [{ id: 'api-balanced', modelId: 'alpha', sourceOptionId: 'api-balanced' }, 'DUPLICATE_OPTION'],
    [
      { id: 'api-alpha', modelId: 'another-model', sourceOptionId: 'api-balanced' },
      'API_MODEL_MISMATCH',
    ],
    [{ id: 'api-alpha', modelId: 'alpha', sourceOptionId: 'missing' }, 'API_SOURCE_NOT_FOUND'],
    [{ id: 'api-alpha', modelId: 'alpha', sourceOptionId: 'api-basic' }, 'CONCRETE_PRICE_REQUIRED'],
  ] as const)(
    '같은 ID 충돌·다른 모델·가격 소유자·묶음 참고 가격을 거부한다: %#',
    (option, code) => {
      const value = input({ apiOptions: [option] }),
        release = releaseWithPrices()
      expect(validateScenarioFields(value, release)).toEqual(
        expect.arrayContaining([expect.objectContaining({ code })]),
      )
      expect(() => buildScenarioModel(value, release)).toThrow(
        expect.objectContaining({ code: 'INVALID_SCENARIO' }),
      )
    },
  )

  it.each([
    { optionId: 'other-owner' },
    { modelId: 'other-model' },
    { scope: { kind: 'organization' as const, organizationId: 'other-organization' } },
  ])('새 계산 ID를 이유로 잘못된 가격의 소유자·모델·조직을 재작성하지 않는다: %#', (override) => {
    const release = releaseWithPrices(
      [
        price('wrong', 'OpenAI', 'input_token', '1', {}),
        price('output', 'OpenAI', 'output_token', '2'),
      ].map((row, index) => (index === 0 ? { ...row, ...override } : row)),
    )
    expect(
      validateScenarioFields(input(), release).some((row) => row.path.startsWith('apiOptions.')),
    ).toBe(true)
    expect(() => buildScenarioModel(input(), release)).toThrow()
  })

  it('정적 개별 가격 참조는 해당 모델만 허용하고 입력 평가일로 동적 가격을 해석한다', () => {
    const release = releaseWithPrices()
    const staticRelease = {
      ...release,
      options: release.options.map((row) => {
        if (row.kind !== 'api' || row.id !== 'api-balanced') return row
        const { priceSelection: _selection, ...base } = row
        void _selection
        return {
          ...base,
          priceReferences: {
            modelId: 'alpha',
            inputPriceRevisionId: 'input-fixed',
            outputPriceRevisionId: 'output-fixed',
          },
        }
      }),
    }
    const staticInput = input({ references: { ...input().references!, vendorPriceSelections: [] } })
    expect(
      buildScenarioModel(staticInput, staticRelease).options.find(
        (row) => row.id === 'api-alpha-groq',
      ),
    ).toMatchObject({ modelId: 'alpha', sourceOptionId: 'api-balanced' })
    const datedInput = input({
      references: { ...input().references!, valuationDate: '2026-10-03' },
    })
    expect(
      buildScenarioModel(datedInput, release).options.find((row) => row.id === 'api-alpha-groq'),
    ).toMatchObject({ priceSelection: { query: { valuationDate: '2026-10-03' } } })
    expect(release.options.find((row) => row.id === 'api-balanced')).toMatchObject({
      priceSelection: { query: { valuationDate: '2026-10-02' } },
    })
  })

  it('도메인은 계산 ID 대신 명시한 원본 소유자를 검사하며 다른 모델 가격을 거부한다', () => {
    const props = {
      ...apiOptionProps(),
      id: 'calculation-alpha',
      sourceOptionId: 'api-balanced',
      modelId: 'alpha',
      priceSelection: { query, revisions: [price('input', 'OpenAI', 'input_token', '1')] },
    }
    expect(createApiOption(props)).toMatchObject({
      id: 'calculation-alpha',
      sourceOptionId: 'api-balanced',
      modelId: 'alpha',
    })
    expect(() => createApiOption({ ...props, sourceOptionId: 'wrong' })).toThrow()
    expect(() => createApiOption({ ...props, modelId: 'wrong' })).toThrow()
  })

  it('문맥·캐시·배치 조건을 해석할 수 없으면 정적 묶음 가격으로 대체하지 않는다', () => {
    const release = releaseWithPrices([
      price('input', 'Groq', 'input_token', '0.05', {
        contextTokens: { from: 5000, until: 10000 },
      }),
      price('output', 'Groq', 'output_token', '0.2'),
    ])
    const original = input({
      references: {
        ...input().references!,
        vendorPriceSelections: [{ optionId: 'api-alpha-groq', priceRevisionId: 'input' }],
      },
    })
    const option = buildScenarioModel(original, release).options.find(
      (row) => row.id === 'api-alpha-groq',
    )
    if (option?.kind !== 'api') throw new Error('구체 대안이 없다.')
    for (const billing of [
      undefined,
      { cacheReadShare: d('0.5'), cacheWriteShare: d('0'), batchShare: d('0.5') },
    ]) {
      const cost = calculateApiOptionCost(
        option,
        [
          {
            key: 'chat',
            volume: tokenVolume(d('1000000'), d('1000000')),
            inputTokensPerRequest: d('1000'),
            ...(billing === undefined ? {} : { billing }),
          },
        ],
        d('1'),
      )
      expect(cost.total.status).toBe('unknown')
    }
  })
})
