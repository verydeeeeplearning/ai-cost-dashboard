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
