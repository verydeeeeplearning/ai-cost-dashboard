import { describe, expect, it } from 'vitest'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

const releaseId = '2026-06-workbook'
const calculation = {
  ...workbookCatalog.priceRecords[0]!,
  recordPurpose: 'calculation',
  modelId: workbookCatalog.models[0]!.id,
  optionId: 'api-basic',
  priceRevisionId: 'input-revision',
  outputPriceRevisionId: 'output-revision',
}

function read(record: object = calculation) {
  const document = {
    ...workbookCatalog,
    schemaVersion: 2,
    priceRecords: [record],
  }
  return new JsonModelCatalogRepository({ [releaseId]: async () => document }).getCatalog(releaseId)
}

describe('형식 2 모델 목록의 가격 기록', () => {
  it('초기 적재의 릴리스·목록 쌍 검사도 실제 계산 개정의 금액 불일치를 거부한다', async () => {
    const api = workbookRelease.deploymentOptions.find((option) => option.kind === 'api')!
    const refs = {
      modelId: calculation.modelId,
      inputPriceRevisionId: 'input-revision',
      outputPriceRevisionId: 'output-revision',
    }
    const release = {
      ...workbookRelease,
      deploymentOptions: workbookRelease.deploymentOptions.map((option) =>
        option.id === api.id
          ? { ...option, model: calculation.modelName, priceReferences: refs }
          : option,
      ),
    }
    const invalidCatalog = {
      ...workbookCatalog,
      schemaVersion: 2,
      priceRecords: [{ ...calculation, optionId: api.id, inputPerMillion: '9876' }],
    }
    await expect(
      new BundledReferenceReleaseParser().parseCatalog(releaseId, invalidCatalog, release),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })

  it('계산 가격의 모델·대안·입력과 출력 개정을 보존하고 근거가 있는 0을 읽는다', async () => {
    const catalog = await read({ ...calculation, inputPerMillion: '0' })
    expect(catalog).toMatchObject({ schemaVersion: 2 })
    expect(catalog.priceRecords[0]).toMatchObject({
      recordPurpose: 'calculation',
      modelId: calculation.modelId,
      optionId: 'api-basic',
      priceRevisionId: 'input-revision',
      outputPriceRevisionId: 'output-revision',
    })
    expect(catalog.priceRecords[0]!.inputPerMillion.toString()).toBe('0')
    expect(Object.isFrozen(catalog.priceRecords[0])).toBe(true)
  })

  it.each(['historical', 'bundle_average'])(
    '정보용 %s 기록은 계산 가격 개정 없이 읽는다',
    async (recordPurpose) => {
      const record = {
        ...workbookCatalog.priceRecords[0]!,
        recordPurpose,
        priceRevisionId: null,
      }
      const catalog = await read(record)
      expect(catalog.priceRecords[0]).toMatchObject({ recordPurpose, priceRevisionId: null })
    },
  )

  it.each([
    { recordPurpose: undefined },
    { priceRevisionId: null },
    { outputPriceRevisionId: undefined },
    { outputPriceRevisionId: 'input-revision' },
    { optionId: undefined },
    { modelId: 'unknown-model' },
    { modelId: workbookCatalog.models[1]!.id },
    { sourceRef: '' },
    { inputPerMillion: '-1' },
  ])('잘못된 계산 가격의 참조와 근거 %j를 거부한다', async (overrides) => {
    await expect(read({ ...calculation, ...overrides })).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  })

  it('묶음 평균을 실제 계산 가격 개정으로 표시하는 입력을 거부한다', async () => {
    await expect(
      read({
        ...workbookCatalog.priceRecords[0]!,
        recordPurpose: 'bundle_average',
        priceRevisionId: 'input-revision',
      }),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })

  it('불변 릴리스 JSON이 API 계산 가격의 입력·출력 개정 참조를 보존한다', async () => {
    const document = {
      ...workbookRelease,
      deploymentOptions: workbookRelease.deploymentOptions.map((option) =>
        option.kind === 'api'
          ? {
              ...option,
              priceReferences: {
                modelId: calculation.modelId,
                inputPriceRevisionId: 'input-revision',
                outputPriceRevisionId: 'output-revision',
              },
            }
          : option,
      ),
    }
    const release = await new JsonReferenceDataRepository([document], releaseId).getRelease(
      releaseId,
    )
    expect(release.options.find(({ kind }) => kind === 'api')).toMatchObject({
      priceReferences: {
        modelId: calculation.modelId,
        inputPriceRevisionId: 'input-revision',
        outputPriceRevisionId: 'output-revision',
      },
    })
  })
})
