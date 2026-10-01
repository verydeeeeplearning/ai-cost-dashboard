import { describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { FakeReferenceDataRepository } from '../../../support/application'
import {
  catalogRelease,
  FakeModelCatalogRepository,
  syntheticCatalog,
} from '../../../support/catalog'
import { d } from '../../../support/values'
import { priceRevisionInput } from '../../../support/price-revision'

const references = {
  modelId: 'alpha',
  inputPriceRevisionId: 'alpha-input',
  outputPriceRevisionId: 'alpha-output',
}
const calculation = {
  modelName: 'Alpha',
  source: 'research' as const,
  recordPurpose: 'calculation' as const,
  modelId: 'alpha',
  optionId: 'api-balanced',
  priceRevisionId: 'alpha-input',
  outputPriceRevisionId: 'alpha-output',
  inputPerMillion: d('0.5'),
  outputPerMillion: d('1'),
  sourceRef: '현재 계산 가격의 원문',
}

function modernCatalog(): ModelCatalog {
  const legacy = syntheticCatalog()
  return {
    ...legacy,
    schemaVersion: 2,
    priceRecords: [
      ...legacy.priceRecords.map((record) => ({
        ...record,
        recordPurpose: 'historical' as const,
        priceRevisionId: null,
      })),
      calculation,
      {
        ...calculation,
        recordPurpose: 'bundle_average' as const,
        priceRevisionId: null,
        outputPriceRevisionId: null,
        inputPerMillion: d('8'),
        outputPerMillion: d('9'),
        sourceRef: '정보용 묶음 평균',
      },
    ],
  }
}

function modernRelease() {
  const base = catalogRelease()
  return {
    ...base,
    options: base.options.map((option) =>
      option.kind === 'api' && option.id === 'api-balanced'
        ? { ...option, model: 'Alpha', priceReferences: references }
        : option,
    ),
  }
}

function list(catalog = modernCatalog(), release = modernRelease()) {
  return new ListModelCatalog({
    referenceData: new FakeReferenceDataRepository(release),
    catalogs: new FakeModelCatalogRepository([catalog]),
  }).execute()
}

describe('형식 2 모델 목록의 실제 계산 가격', () => {
  it('형식 3의 미확인 모델을 유지하고 정보용 묶음 평균을 대표 단가로 사용하지 않는다', async () => {
    const base = modernCatalog()
    const catalog = {
      ...base,
      schemaVersion: 3 as const,
      models: base.models.map((model) => ({ ...model, qualityTier: null, weights: null })),
    }
    const result = valueOrThrow(await list(catalog))
    expect(result.schemaVersion).toBe(3)
    expect(result.models).toHaveLength(4)
    expect(result.models.find(({ id }) => id === 'alpha')).toMatchObject({
      qualityTier: null,
      weights: null,
      priceAgreement: 'consistent',
      listPrice: { recordPurpose: 'calculation', inputPerMillion: { amount: '0.5' } },
    })
  })

  it('GPU 목록도 실제 구성 가격·약정·선납·과금 시간 개정을 사용한다', async () => {
    const base = modernRelease()
    const release = {
      ...base,
      options: base.options.map((option) =>
        option.id !== 'gpu-instance'
          ? option
          : {
              ...option,
              acquisition: {
                kind: 'rental' as const,
                billingUnit: 'gpu_hour' as const,
                prices: [
                  {
                    pricingCondition: 'reserved_1_year' as const,
                    pricePerUnit: d('99'),
                    billedHoursPerMonth: d('720'),
                    sourceRef: 'calendar-hours',
                  },
                ],
              },
              priceSelection: {
                query: {
                  scope: { kind: 'public' as const },
                  modelId: 'alpha',
                  optionId: option.id,
                  provider: 'GPU provider',
                  channel: 'gpu_rental',
                  region: null,
                  valuationDate: '2026-09-28',
                },
                revisions: [
                  priceRevisionInput({
                    id: 'gpu-published',
                    modelId: 'alpha',
                    optionId: option.id,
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
              },
            },
      ),
    }
    const result = valueOrThrow(await list(undefined, release))
    const price = result.models
      .find((model) => model.id === 'alpha')!
      .gpuPrices.find((entry) => entry.option.id === 'gpu-instance')!
    expect(price).toMatchObject({
      per: 'unit',
      price: { amount: '0.5', currency: 'USD' },
      commitmentMonths: '12',
      upfrontPerUnit: { amount: '120', currency: 'USD' },
      billedHoursPerMonth: '720',
      sourceRef: 'gpu-published',
    })
  })

  it('실제 가격 개정 ID가 다른 소유 대안·원문 내용으로 재사용되면 같은 금액이어도 거부한다', async () => {
    const release = modernRelease()
    const api = release.options.find((option) => option.id === 'api-balanced')!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    const selection = (optionId: string) => ({
      query: {
        scope: { kind: 'public' as const },
        modelId: 'alpha',
        optionId,
        provider: 'OpenAI',
        channel: 'native_api',
        region: null,
        valuationDate: '2026-09-28',
      },
      revisions: [
        priceRevisionInput({
          id: 'alpha-input',
          optionId,
          modelId: 'alpha',
          rate: '0.5',
          unitQuantity: '1000000',
        }),
        priceRevisionInput({
          id: 'alpha-output',
          optionId,
          modelId: 'alpha',
          dimension: 'output_token',
          rate: '1',
          unitQuantity: '1000000',
        }),
      ],
    })
    expect(
      await list(modernCatalog(), {
        ...release,
        options: [
          ...release.options.filter((option) => option.id !== api.id),
          { ...api, priceSelection: selection(api.id) },
          { ...api, id: 'api-second', priceSelection: selection('api-second') },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
  })

  it('대안 A에 대안 B의 가격 선택을 붙인 목록도 거부한다', async () => {
    const release = modernRelease()
    const query = {
      scope: { kind: 'public' as const },
      modelId: 'alpha',
      optionId: 'other-api',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
    }
    const revisions = [
      priceRevisionInput({
        id: 'alpha-input',
        optionId: query.optionId,
        modelId: 'alpha',
        rate: '0.5',
        unitQuantity: '1000000',
      }),
      priceRevisionInput({
        id: 'alpha-output',
        optionId: query.optionId,
        modelId: 'alpha',
        dimension: 'output_token',
        rate: '1',
        unitQuantity: '1000000',
      }),
    ]
    expect(
      await list(modernCatalog(), {
        ...release,
        options: release.options.map((option) =>
          option.kind === 'api' && option.id === 'api-balanced'
            ? { ...option, priceSelection: { query, revisions } }
            : option,
        ),
      }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
  })

  it.each([
    {
      inputConditions: { contextTokens: { from: 0, until: 200000 } },
      outputConditions: { contextTokens: { from: 200000, until: null } },
      effectiveFrom: '2026-09-28',
    },
    { inputConditions: {}, outputConditions: {}, effectiveFrom: '2026-10-01' },
    {
      inputConditions: { batch: true },
      outputConditions: { batch: false },
      effectiveFrom: '2026-09-28',
    },
    {
      inputConditions: { cacheTtlSeconds: 300 },
      outputConditions: { cacheTtlSeconds: 3600 },
      effectiveFrom: '2026-09-28',
    },
  ])(
    '하나의 조건과 평가일에서 선택할 수 없는 계산 가격 쌍 %j를 거부한다',
    async ({ inputConditions, outputConditions, effectiveFrom }) => {
      const release = modernRelease()
      const query = {
        scope: { kind: 'public' as const },
        modelId: 'alpha',
        optionId: 'api-balanced',
        provider: 'OpenAI',
        channel: 'native_api',
        region: null,
        valuationDate: '2026-09-28',
      }
      const revisions = [
        priceRevisionInput({
          id: 'alpha-input',
          modelId: query.modelId,
          optionId: query.optionId,
          rate: '0.5',
          unitQuantity: '1000000',
          conditions: inputConditions,
          effectiveFrom,
        }),
        priceRevisionInput({
          id: 'alpha-output',
          modelId: query.modelId,
          optionId: query.optionId,
          dimension: 'output_token',
          rate: '1',
          unitQuantity: '1000000',
          conditions: outputConditions,
          effectiveFrom,
        }),
      ]
      expect(
        await list(modernCatalog(), {
          ...release,
          options: release.options.map((option) =>
            option.kind === 'api' && option.id === 'api-balanced'
              ? { ...option, priceSelection: { query, revisions } }
              : option,
          ),
        }),
      ).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
    },
  )

  it('조건별 개정이 연결된 대안의 대표 가격은 남아 있는 정적 가격 대신 실제 개정에서 읽는다', async () => {
    const release = modernRelease()
    const query = {
      scope: { kind: 'public' as const },
      modelId: 'alpha',
      optionId: 'api-balanced',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
    }
    const revisions = [
      priceRevisionInput({ ...query, id: 'alpha-input', rate: '0.5', unitQuantity: '1000000' }),
      priceRevisionInput({
        ...query,
        id: 'alpha-output',
        dimension: 'output_token',
        rate: '1',
        unitQuantity: '1000000',
      }),
    ]
    const result = valueOrThrow(
      await list(modernCatalog(), {
        ...release,
        options: release.options.map((option) =>
          option.kind === 'api' && option.id === 'api-balanced'
            ? {
                ...option,
                pricing: { ...option.pricing, inputPerMillion: d('9'), outputPerMillion: d('9') },
                priceSelection: { query, revisions },
              }
            : option,
        ),
      }),
    )
    expect(result.models.find(({ id }) => id === 'alpha')!.listPrice).toMatchObject({
      inputPerMillion: { amount: '0.5', currency: 'USD' },
      outputPerMillion: { amount: '1', currency: 'USD' },
      priceRevisionId: 'alpha-input',
    })
  })

  it('같은 대안의 여러 컨텍스트 개정은 각 행을 보존하고 컨텍스트 선택을 요구한다', async () => {
    const release = modernRelease()
    const query = {
      scope: { kind: 'public' as const },
      modelId: 'alpha',
      optionId: 'api-balanced',
      provider: 'OpenAI',
      channel: 'native_api',
      region: null,
      valuationDate: '2026-09-28',
    }
    const short = { contextTokens: { from: 0, until: 200000 } }
    const long = { contextTokens: { from: 200000, until: null } }
    const revisions = [
      priceRevisionInput({
        ...query,
        id: 'alpha-input',
        rate: '0.5',
        unitQuantity: '1000000',
        conditions: short,
      }),
      priceRevisionInput({
        ...query,
        id: 'alpha-output',
        dimension: 'output_token',
        rate: '1',
        unitQuantity: '1000000',
        conditions: short,
      }),
      priceRevisionInput({
        ...query,
        id: 'long-input',
        rate: '0.8',
        unitQuantity: '1000000',
        conditions: long,
      }),
      priceRevisionInput({
        ...query,
        id: 'long-output',
        dimension: 'output_token',
        rate: '1.2',
        unitQuantity: '1000000',
        conditions: long,
      }),
    ]
    const catalog = modernCatalog()
    const result = valueOrThrow(
      await list(
        {
          ...catalog,
          priceRecords: [
            ...catalog.priceRecords,
            {
              ...calculation,
              priceRevisionId: 'long-input',
              outputPriceRevisionId: 'long-output',
              inputPerMillion: d('0.8'),
              outputPerMillion: d('1.2'),
            },
          ],
        },
        {
          ...release,
          options: release.options.map((option) =>
            option.kind === 'api' && option.id === 'api-balanced'
              ? { ...option, priceSelection: { query, revisions } }
              : option,
          ),
        },
      ),
    )
    const alpha = result.models.find(({ id }) => id === 'alpha')!
    expect(alpha.listPrice).toBeUndefined()
    expect(alpha.priceSelectionRequired).toBe(true)
    expect(
      alpha.tokenPrices.filter(({ recordPurpose }) => recordPurpose === 'calculation'),
    ).toHaveLength(2)
  })

  it('GPU 계산 가격의 실제 약정·선납·과금 시간을 목록에도 보존한다', async () => {
    const release = modernRelease()
    const result = valueOrThrow(
      await list(modernCatalog(), {
        ...release,
        options: release.options.map((option) =>
          option.kind === 'gpu' && option.acquisition.kind === 'rental'
            ? {
                ...option,
                acquisition: {
                  ...option.acquisition,
                  prices: option.acquisition.prices.map((price) => ({
                    ...price,
                    commitmentMonths: d('6'),
                    upfrontPerUnit: d('120'),
                    billedHoursPerMonth: d('720'),
                  })),
                },
              }
            : option,
        ),
      }),
    )
    expect(result.models.find(({ id }) => id === 'alpha')!.gpuPrices[0]).toMatchObject({
      commitmentMonths: '6',
      upfrontPerUnit: { amount: '120', currency: 'USD' },
      billedHoursPerMonth: '720',
    })
  })

  it('대표 가격은 계산 가격 개정에서 읽으며 다른 과거·묶음 가격으로 바꾸지 않는다', async () => {
    const catalog = valueOrThrow(await list())
    const alpha = catalog.models.find(({ id }) => id === 'alpha')!
    expect(alpha.listPrice).toMatchObject({
      recordPurpose: 'calculation',
      priceRevisionId: 'alpha-input',
      outputPriceRevisionId: 'alpha-output',
      inputPerMillion: { amount: '0.5', currency: 'USD' },
      outputPerMillion: { amount: '1', currency: 'USD' },
      option: { id: 'api-balanced' },
    })
    expect(alpha.priceAgreement).toBe('consistent')
    expect(
      alpha.tokenPrices.filter(({ recordPurpose }) => recordPurpose === 'historical'),
    ).toHaveLength(2)
    expect(alpha.tokenPrices.some(({ recordPurpose }) => recordPurpose === 'bundle_average')).toBe(
      true,
    )
  })

  it('같은 계산 개정으로 기록한 금액이 실제 계산 가격과 다르면 거부한다', async () => {
    const catalog = modernCatalog()
    const changed = {
      ...catalog,
      priceRecords: catalog.priceRecords.map((record) =>
        record.recordPurpose === 'calculation' ? { ...record, inputPerMillion: d('9') } : record,
      ),
    }
    expect(await list(changed)).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_DATA_INVALID' },
    })
  })

  it('같은 불변 개정 ID에 서로 다른 계산 금액을 가진 대안이 있으면 대표 가격을 고르지 않는다', async () => {
    const release = modernRelease()
    const api = release.options.find(
      (option) => option.kind === 'api' && option.id === 'api-balanced',
    )!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    expect(
      await list(modernCatalog(), {
        ...release,
        options: [
          ...release.options,
          {
            ...api,
            id: 'api-second',
            pricing: { ...api.pricing, inputPerMillion: d('9') },
          },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
  })

  it('같은 불변 개정과 금액을 여러 구성 대안이 공유하면 대표 가격 1개로 읽는다', async () => {
    const release = modernRelease()
    const api = release.options.find(
      (option) => option.kind === 'api' && option.id === 'api-balanced',
    )!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    const catalog = valueOrThrow(
      await list(modernCatalog(), {
        ...release,
        options: [...release.options, { ...api, id: 'api-second' }],
      }),
    )
    const alpha = catalog.models.find(({ id }) => id === 'alpha')!
    expect(alpha.listPrice?.inputPerMillion.amount).toBe('0.5')
    expect(alpha.priceSelectionRequired).toBe(false)
    expect(alpha.priceAgreement).toBe('consistent')
  })

  it('다른 모델이나 대안·개정에 연결한 계산 가격 참조를 거부한다', async () => {
    const release = modernRelease()
    const changed = {
      ...release,
      options: release.options.map((option) =>
        option.kind === 'api' && option.id === 'api-balanced'
          ? { ...option, priceReferences: { ...references, inputPriceRevisionId: 'other-input' } }
          : option,
      ),
    }
    expect(await list(modernCatalog(), changed)).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_DATA_INVALID' },
    })
  })

  it('여러 계산 조건의 가격이 있으면 대표 가격을 비우고 모든 행과 조건 선택 안내를 반환한다', async () => {
    const release = modernRelease()
    const api = release.options.find(
      (option) => option.kind === 'api' && option.id === 'api-balanced',
    )!
    if (api.kind !== 'api') throw new Error('API 대안이 필요하다.')
    const second = {
      ...api,
      id: 'api-second',
      name: '다른 리전의 Alpha',
      priceReferences: {
        ...references,
        inputPriceRevisionId: 'second-input',
        outputPriceRevisionId: 'second-output',
      },
      pricing: { ...api.pricing, inputPerMillion: d('1'), outputPerMillion: d('2') },
    }
    const catalog = modernCatalog()
    const result = valueOrThrow(
      await list(
        {
          ...catalog,
          priceRecords: [
            ...catalog.priceRecords,
            {
              ...calculation,
              optionId: second.id,
              priceRevisionId: 'second-input',
              outputPriceRevisionId: 'second-output',
              inputPerMillion: d('1'),
              outputPerMillion: d('2'),
            },
          ],
        },
        { ...release, options: [...release.options, second] },
      ),
    )
    const alpha = result.models.find(({ id }) => id === 'alpha')!
    expect(alpha.listPrice).toBeUndefined()
    expect(alpha.priceSelectionRequired).toBe(true)
    expect(alpha.priceAgreement).toBe('consistent')
    expect(
      alpha.tokenPrices.filter(({ recordPurpose }) => recordPurpose === 'calculation'),
    ).toHaveLength(4)
  })

  it('형식 2의 정보용 과거 기록만 있으면 과거 모델 단가표를 현재 대표 가격으로 올리지 않는다', async () => {
    const catalog = modernCatalog()
    const result = valueOrThrow(
      await list({
        ...catalog,
        priceRecords: catalog.priceRecords.filter(
          (record) => record.recordPurpose !== 'calculation',
        ),
      }),
    )
    const beta = result.models.find(({ id }) => id === 'beta')!
    expect(beta.listPrice).toBeUndefined()
    expect(beta.priceAgreement).toBe('none')
    expect(
      beta.tokenPrices.filter(({ recordPurpose }) => recordPurpose === 'historical'),
    ).toHaveLength(3)
  })
})
