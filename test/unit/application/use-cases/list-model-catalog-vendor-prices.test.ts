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
import { priceRevisionInput } from '../../../support/price-revision'
import { d } from '../../../support/values'

const query = {
  scope: { kind: 'public' as const },
  modelId: 'alpha',
  optionId: 'api-balanced',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  valuationDate: '2026-09-28',
}

function modernCatalog(): ModelCatalog {
  const legacy = syntheticCatalog()
  return {
    ...legacy,
    schemaVersion: 2,
    priceRecords: [
      {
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
      },
    ],
  }
}

/** api-balanced의 가격 선택에 OpenAI 계산 가격과 다른 공급업체 2곳의 비교 가격을 함께 둔다. */
function release() {
  const base = catalogRelease()
  const revisions = [
    priceRevisionInput({ ...query, id: 'alpha-input', rate: '0.5', unitQuantity: '1000000' }),
    priceRevisionInput({
      ...query,
      id: 'alpha-output',
      dimension: 'output_token',
      rate: '1',
      unitQuantity: '1000000',
    }),
    priceRevisionInput({
      ...query,
      id: 'groq-input',
      provider: 'Groq',
      rate: '0.0000001',
      unitQuantity: '1',
      effectiveFrom: '2026-05-01',
    }),
    priceRevisionInput({
      ...query,
      id: 'groq-output',
      provider: 'Groq',
      dimension: 'output_token',
      rate: '0.0000003',
      unitQuantity: '1',
      effectiveFrom: '2026-09-01',
    }),
    priceRevisionInput({
      ...query,
      id: 'openrouter-input',
      provider: 'OpenRouter',
      market: { vendorChannel: 'aggregator' },
      rate: '0.05',
      unitQuantity: '1000000',
    }),
    priceRevisionInput({
      ...query,
      id: 'eur-input',
      provider: 'Euro Cloud',
      currency: 'EUR',
      rate: '0.1',
      unitQuantity: '1000000',
    }),
  ]
  return {
    ...base,
    options: base.options.map((option) =>
      option.kind === 'api' && option.id === 'api-balanced'
        ? {
            ...option,
            model: 'Alpha',
            priceReferences: {
              modelId: 'alpha',
              inputPriceRevisionId: 'alpha-input',
              outputPriceRevisionId: 'alpha-output',
            },
            priceSelection: { query, revisions },
          }
        : option,
    ),
  }
}

function list(today?: string) {
  return new ListModelCatalog({
    referenceData: new FakeReferenceDataRepository(release()),
    catalogs: new FakeModelCatalogRepository([modernCatalog()]),
    ...(today === undefined ? {} : { clock: { now: () => `${today}T09:00:00.000Z` } }),
  }).execute()
}

describe('모델 목록의 공급업체별 가격 비교(2D 6-3)', () => {
  it('가격 개정의 공급업체별 USD 단가를 비교 행으로 반환하고, 현재 계산 가격과 최저가를 표시한다', async () => {
    // Act
    const alpha = valueOrThrow(await list('2026-09-30')).models.find(({ id }) => id === 'alpha')!

    // Assert
    expect(alpha.vendorPrices?.rows.map((row) => [row.provider, row.blendedPerMillion])).toEqual([
      ['Groq', '0.15'],
      ['OpenAI', '0.625'],
      ['OpenRouter', null],
    ])
    expect(alpha.vendorPrices?.rows.find((row) => row.isCurrent)?.provider).toBe('OpenAI')
    expect(alpha.vendorPrices?.rows.find((row) => row.isLowest)?.provider).toBe('Groq')
    expect(alpha.vendorPrices?.rows.find((row) => row.provider === 'OpenRouter')?.label).toBe(
      'openrouter',
    )
  })

  it('확인일은 가격 개정의 적용 시작일이고, 행의 가장 오래된 날짜로 신선도를 표시한다', async () => {
    // Act
    const alpha = valueOrThrow(await list('2026-09-30')).models.find(({ id }) => id === 'alpha')!

    // Assert
    expect(alpha.vendorPrices?.rows.find((row) => row.provider === 'Groq')).toMatchObject({
      checkedOn: '2026-05-01',
      freshness: 'stale',
    })
    expect(alpha.vendorPrices?.rows.find((row) => row.provider === 'OpenAI')).toMatchObject({
      checkedOn: '2026-09-28',
      freshness: 'fresh',
    })
  })

  it('비교 행마다 계산에 선택할 수 있는 API 대안과 그 대안의 가격 개정을 반환한다(2D 7-5)', async () => {
    // Act
    const alpha = valueOrThrow(await list('2026-09-30')).models.find(({ id }) => id === 'alpha')!
    const rowOf = (provider: string) =>
      alpha.vendorPrices?.rows.find((row) => row.provider === provider)

    // Assert
    expect(rowOf('Groq')?.selectableOptions).toEqual([
      { optionId: 'api-balanced', priceRevisionId: 'groq-input' },
    ])
    expect(rowOf('OpenAI')?.selectableOptions).toEqual([
      { optionId: 'api-balanced', priceRevisionId: 'alpha-input' },
    ])
  })

  it('USD가 아닌 개정은 환산 근거가 없으므로 비교 행에서 제외한다', async () => {
    // Act
    const alpha = valueOrThrow(await list('2026-09-30')).models.find(({ id }) => id === 'alpha')!

    // Assert
    expect(alpha.vendorPrices?.rows.map((row) => row.provider)).not.toContain('Euro Cloud')
  })

  it('기준일을 알 수 없는 구성(시계 없음)은 비교 행을 반환하지 않는다', async () => {
    // Act
    const alpha = valueOrThrow(await list()).models.find(({ id }) => id === 'alpha')!

    // Assert
    expect(alpha.vendorPrices).toBeUndefined()
  })
})
