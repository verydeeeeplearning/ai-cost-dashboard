import { describe, expect, it } from 'vitest'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

const RELEASE_ID = '2026-06-workbook'

type CatalogDocument = typeof workbookCatalog

function repository(document: unknown = workbookCatalog) {
  return new JsonModelCatalogRepository({ [RELEASE_ID]: async () => document })
}

function edited(edit: (document: CatalogDocument) => unknown): unknown {
  return edit(structuredClone(workbookCatalog))
}

describe('JsonModelCatalogRepository 워크북 모델 목록', () => {
  it('기준정보 릴리스와 같은 릴리스 ID로 모델 단가표의 34개 모델을 읽는다', async () => {
    // Act
    const catalog = await repository().getCatalog(RELEASE_ID)

    // Assert
    expect(catalog.releaseId).toBe(workbookRelease.releaseId)
    // 워크북은 측정일을 기록하지 않는다. 반면 비용 분석표 B18은 공개 가중치 모델 단가의 제공 경로를 설명하므로, 제공
    // 경로별 단가가 없다고 적지 않는다.
    expect(catalog.sourceNote).toContain('워크북은 측정일을 기록하지 않는다.')
    expect(catalog.sourceNote).toContain('NeoCloud API 단가')
    expect(catalog.sourceNote).toContain('다른 공개 가중치 모델은 개발사 API 단가')
    expect(catalog.sourceNote).toContain('Cost Analysis!B18')
    expect(catalog.sourceNote).not.toContain('제공 경로별 단가를 기록하지 않는다')
    expect(catalog.models).toHaveLength(34)
    expect(catalog.models[0]).toMatchObject({
      id: 'claude-haiku-4-5',
      name: 'Claude Haiku 4.5',
      company: 'Anthropic',
      weights: 'closed',
      qualityTier: 'basic',
      sourceRef: 'AI Source Model Cost Data Colle!B10:G10',
    })
    // 원본 위치는 상세에 표시하는 회사, 모델, 공개 여부, 등급, 적합한 용도, 주요 기능의 셀(B~G열)을 모두 포함한다.
    expect(catalog.models.map(({ sourceRef }) => sourceRef)).toEqual(
      Array.from(
        { length: 34 },
        (_, index) => `AI Source Model Cost Data Colle!B${index + 10}:G${index + 10}`,
      ),
    )
    expect(catalog.models.filter(({ weights }) => weights === 'open')).toHaveLength(19)
    expect(
      ['basic', 'balanced', 'flagship'].map(
        (tier) => catalog.models.filter(({ qualityTier }) => qualityTier === tier).length,
      ),
    ).toEqual([7, 12, 15])
  })

  it('단가 기록은 출처 시트와 셀 위치를 가지며, 금액은 10진수로 읽는다', async () => {
    // Act
    const catalog = await repository().getCatalog(RELEASE_ID)

    // Assert
    expect(catalog.priceRecords).toHaveLength(82)
    const ultra = catalog.priceRecords.filter(({ modelName }) =>
      ['Nemotron 3 Ultra', 'NVIDIA Nemotron 3 Ultra'].includes(modelName),
    )
    expect(
      ultra.map(({ source, inputPerMillion, outputPerMillion, sourceRef }) => [
        source,
        inputPerMillion.toString(),
        outputPerMillion.toString(),
        sourceRef,
      ]),
    ).toEqual([
      ['model_price_sheet', '5', '2.5', 'AI Source Model Cost Data Colle!H26:I26'],
      ['cost_analysis', '0.6', '3.6', 'Cost Analysis!G37:H37'],
      ['research', '0.5', '2.5', 'AI Models Competitive Research!L13:M13'],
    ])
  })

  it('비용 분석표가 NeoCloud API 단가라고 설명한 모델 3개의 비용 분석표 단가 기록에만 그 근거를 적는다', async () => {
    // Act
    const catalog = await repository().getCatalog(RELEASE_ID)

    // Assert: 비용 분석표 B18은 DeepSeek-V4-Pro(32행), Nemotron 3 Ultra(37행), Llama 4 Maverick(42행)의 단가가
    // NeoCloud API 단가이고, 다른 공개 가중치 모델은 개발사 API 단가라고 적는다.
    const neoCloud = catalog.priceRecords.filter(
      ({ note }) => note?.includes('NeoCloud API 단가') === true,
    )
    expect(neoCloud.map(({ source, sourceRef }) => [source, sourceRef])).toEqual([
      ['cost_analysis', 'Cost Analysis!G32:H32'],
      ['cost_analysis', 'Cost Analysis!G37:H37'],
      ['cost_analysis', 'Cost Analysis!G42:H42'],
    ])
    for (const record of neoCloud) {
      expect(record.note).toContain('Cost Analysis!B18')
    }
  })

  it('화면에 표시하는 모델 목록 문구에 금지 표현이 없다', () => {
    // Arrange
    const text = JSON.stringify(workbookCatalog)

    // Assert
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(text).not.toContain(expression)
    }
  })

  it('별칭 사전은 모델 조사표의 이름 2개를 연결하고, 연결하지 않은 이름 4개의 사유를 함께 읽는다', async () => {
    // Act
    const catalog = await repository().getCatalog(RELEASE_ID)

    // Assert
    expect(catalog.aliases.map(({ name, modelId }) => [name, modelId])).toEqual([
      ['NVIDIA Nemotron 3 Ultra', 'nemotron-3-ultra'],
      ['Cohere Command A+', 'command-a-plus'],
    ])
    expect(catalog.nameNotes.map(({ name }) => name)).toEqual([
      'Qwen3.6',
      'Sarvam-105B',
      'DeepSeek V4',
      'Meta Llama 4 (Scout / Maverick)',
    ])
  })

  it('공통 지표는 측정 항목, 원문 값, 셀 위치를 가지며, 워크북에는 측정일이 없다', async () => {
    // Act
    const catalog = await repository().getCatalog(RELEASE_ID)

    // Assert
    expect(catalog.metrics).toHaveLength(114)
    expect(catalog.metrics.every(({ measuredAt }) => measuredAt === undefined)).toBe(true)
    expect(
      catalog.metrics.find(
        ({ modelName, label }) => modelName === 'Claude Opus 4.8' && label === 'SWE-Bench Verified',
      ),
    ).toEqual({
      modelName: 'Claude Opus 4.8',
      kind: 'benchmark',
      label: 'SWE-Bench Verified',
      value: '88.6%',
      sourceRef: 'AI Models Competitive Research!P7',
    })
    expect(catalog.profiles).toHaveLength(14)
  })

  it('등록하지 않은 릴리스는 RELEASE_NOT_FOUND로 거부한다', async () => {
    // Act & Assert
    await expect(repository().getCatalog('2027-01-workbook')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('같은 릴리스의 모델 목록은 한 번만 불러와 검사하고, 같은 결과를 반환한다', async () => {
    // Arrange
    let loads = 0
    const repo = new JsonModelCatalogRepository({
      [RELEASE_ID]: async () => {
        loads += 1
        return workbookCatalog
      },
    })

    // Act
    const [first, second] = await Promise.all([
      repo.getCatalog(RELEASE_ID),
      repo.getCatalog(RELEASE_ID),
    ])
    const third = await repo.getCatalog(RELEASE_ID)

    // Assert
    expect(loads).toBe(1)
    expect(second).toBe(first)
    expect(third).toBe(first)
  })

  it('모델 목록 파일을 불러오지 못하면 REFERENCE_DATA_UNAVAILABLE로 거부하고, 다음 요청에서 다시 불러온다', async () => {
    // Arrange
    let loads = 0
    const repo = new JsonModelCatalogRepository({
      [RELEASE_ID]: async () => {
        loads += 1
        if (loads === 1) {
          throw new TypeError('Failed to fetch dynamically imported module')
        }
        return workbookCatalog
      },
    })

    // Act & Assert
    await expect(repo.getCatalog(RELEASE_ID)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_UNAVAILABLE',
    })
    await expect(repo.getCatalog(RELEASE_ID)).resolves.toMatchObject({ releaseId: RELEASE_ID })
    expect(loads).toBe(2)
  })

  it('형식이 잘못된 모델 목록은 다시 요청해도 다시 불러오지 않고 같은 오류로 거부한다', async () => {
    // Arrange
    let loads = 0
    const repo = new JsonModelCatalogRepository({
      [RELEASE_ID]: async () => {
        loads += 1
        return { ...workbookCatalog, extra: true }
      },
    })

    // Act & Assert
    await expect(repo.getCatalog(RELEASE_ID)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
    await expect(repo.getCatalog(RELEASE_ID)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
    expect(loads).toBe(1)
  })

  it.each<[string, (document: CatalogDocument) => unknown]>([
    ['릴리스 ID가 다른 문서', (document) => ({ ...document, releaseId: '2027-01-workbook' })],
    ['알 수 없는 속성', (document) => ({ ...document, extra: true })],
    [
      '같은 ID의 모델',
      (document) => ({
        ...document,
        models: [...document.models, { ...document.models[0], name: 'Claude Haiku Copy' }],
      }),
    ],
    [
      '없는 모델을 가리키는 별칭',
      (document) => ({
        ...document,
        aliases: [...document.aliases, { name: 'Unknown Model', modelId: 'unknown-model' }],
      }),
    ],
    [
      '0원 단가',
      (document) => ({
        ...document,
        priceRecords: [{ ...document.priceRecords[0], inputPerMillion: '0' }],
      }),
    ],
    [
      '알 수 없는 단가 출처',
      (document) => ({
        ...document,
        priceRecords: [{ ...document.priceRecords[0], source: 'web' }],
      }),
    ],
    [
      '벤치마크 이름이 없는 벤치마크 지표',
      (document) => ({
        ...document,
        metrics: [{ modelName: 'GPT-5.5', kind: 'benchmark', value: '82.7%', sourceRef: 'P9' }],
      }),
    ],
    [
      '달력에 없는 측정일',
      (document) => ({
        ...document,
        metrics: [{ ...document.metrics[0], measuredAt: '2026-13-01' }],
      }),
    ],
  ])('형식이 잘못된 문서(%s)는 REFERENCE_DATA_INVALID로 거부한다', async (_case, edit) => {
    // Act & Assert
    await expect(repository(edited(edit)).getCatalog(RELEASE_ID)).rejects.toMatchObject({
      code: 'REFERENCE_DATA_INVALID',
    })
  })
})
