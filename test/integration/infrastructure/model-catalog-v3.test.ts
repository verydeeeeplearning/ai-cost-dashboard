import { describe, expect, it } from 'vitest'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

const model = catalog.models[0]!
const document = {
  ...catalog,
  schemaVersion: 3,
  models: [{ ...model, qualityTier: null, weights: null }],
  aliases: [],
  priceRecords: [],
}
const calculation = {
  ...catalog.priceRecords[0]!,
  recordPurpose: 'calculation',
  modelId: model.id,
  optionId: 'api-basic',
  priceRevisionId: 'input-revision',
  outputPriceRevisionId: 'output-revision',
}

function read(raw: unknown = document) {
  return new JsonModelCatalogRepository({ [catalog.releaseId]: async () => raw }).getCatalog(
    catalog.releaseId,
  )
}

describe('형식 3 모델 목록', () => {
  it('등급과 가중치 공개 여부가 미확인인 모델을 불변 목록에 유지한다', async () => {
    const result = await read()
    expect(result).toMatchObject({ schemaVersion: 3, models: document.models, priceRecords: [] })
    expect(Object.isFrozen(result.models[0])).toBe(true)
  })

  it('계산 개정과 근거가 있는 0원 가격을 보존한다', async () => {
    const result = await read({
      ...document,
      priceRecords: [{ ...calculation, inputPerMillion: '0' }],
    })
    expect(result.priceRecords[0]).toMatchObject({
      recordPurpose: 'calculation',
      modelId: model.id,
      priceRevisionId: 'input-revision',
      outputPriceRevisionId: 'output-revision',
    })
    expect(result.priceRecords[0]!.inputPerMillion.toString()).toBe('0')
  })

  it.each([{ modelId: 'unknown' }, { outputPriceRevisionId: 'input-revision' }])(
    '잘못된 모델과 가격 개정 %j를 거부한다',
    async (overrides) => {
      await expect(
        read({ ...document, priceRecords: [{ ...calculation, ...overrides }] }),
      ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
    },
  )

  it('릴리스의 계산 가격과 다른 형식 3 가격을 공용 파서가 거부한다', async () => {
    await expect(
      new BundledReferenceReleaseParser().parseCatalog(
        catalog.releaseId,
        { ...document, priceRecords: [calculation] },
        release,
      ),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })

  it.each([1, 2])(
    '구형 형식 %s에는 미확인 등급과 가중치를 허용하지 않는다',
    async (schemaVersion) => {
      await expect(read({ ...document, schemaVersion })).rejects.toMatchObject({
        code: 'REFERENCE_DATA_INVALID',
      })
    },
  )
})
