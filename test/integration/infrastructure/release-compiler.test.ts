import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type {
  CompileReleaseRequest,
  ReleaseDocumentSource,
} from '@/application/platform/ports/release-compiler'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { priceRevisionInput } from '../../support/price-revision'

const MODERN = 'modern-base'
const INPUT_ID = '00000000-0000-4000-8000-000000000901'
const OUTPUT_ID = '00000000-0000-4000-8000-000000000902'
const apiOption = release.deploymentOptions.find((option) => option.kind === 'api')!
const price = (overrides: Partial<PriceRevision>) =>
  priceRevisionInput({
    optionId: apiOption.id,
    modelId: 'gpt-5-4',
    provider: 'OpenAI',
    unitQuantity: '1000000',
    evidenceIds: [randomUUID()],
    ...overrides,
  })
const input = price({ id: INPUT_ID, logicalKey: 'input', rate: '2' })
const output = price({ id: OUTPUT_ID, logicalKey: 'output', dimension: 'output_token', rate: '8' })

/** 첫 API 대안이 입력·출력 가격 개정을 사용하는 형식 3 공개 릴리스다. */
function modernRelease() {
  return {
    ...release,
    schemaVersion: 3,
    releaseId: MODERN,
    publication: {
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      referenceRevisionIds: [INPUT_ID, OUTPUT_ID],
    },
    deploymentOptions: release.deploymentOptions.map((option) =>
      option.id !== apiOption.id
        ? option
        : {
            ...option,
            model: 'GPT-5.4',
            priceSelection: {
              query: {
                scope: { kind: 'public' },
                modelId: 'gpt-5-4',
                optionId: option.id,
                provider: 'OpenAI',
                channel: 'native_api',
                region: null,
                valuationDate: '2026-09-28',
              },
              revisions: [input, output],
            },
          },
    ),
  }
}
const INCONSISTENT = 'modern-inconsistent'
/** 계산 가격 행 1개와 정보용 과거 기록·묶음 평균 행을 가진 형식 2 모델 목록이다. */
function modernCatalog(releaseId: string, calculationInput = '2') {
  const base = { modelName: 'GPT-5.4', sourceRef: 'https://example.com/pricing' }
  return {
    ...catalog,
    schemaVersion: 2,
    releaseId,
    priceRecords: [
      {
        ...base,
        source: 'published_price',
        recordPurpose: 'calculation',
        modelId: 'gpt-5-4',
        optionId: apiOption.id,
        priceRevisionId: INPUT_ID,
        outputPriceRevisionId: OUTPUT_ID,
        inputPerMillion: calculationInput,
        outputPerMillion: '8',
      },
      {
        ...base,
        source: 'model_price_sheet',
        recordPurpose: 'historical',
        priceRevisionId: INPUT_ID,
        outputPriceRevisionId: OUTPUT_ID,
        inputPerMillion: '2',
        outputPerMillion: '8',
      },
      {
        ...base,
        source: 'research',
        recordPurpose: 'bundle_average',
        priceRevisionId: null,
        inputPerMillion: '3',
        outputPerMillion: '9',
      },
    ],
  }
}
const source: ReleaseDocumentSource = {
  async read(releaseId) {
    if (releaseId === release.releaseId)
      return { releaseDocument: release, modelCatalogDocument: catalog }
    if (releaseId === MODERN)
      return { releaseDocument: modernRelease(), modelCatalogDocument: modernCatalog(MODERN) }
    if (releaseId === INCONSISTENT)
      return {
        releaseDocument: { ...modernRelease(), releaseId: INCONSISTENT },
        modelCatalogDocument: modernCatalog(INCONSISTENT, '9'),
      }
    return null
  },
}
const request = (overrides: Partial<CompileReleaseRequest> = {}): CompileReleaseRequest => ({
  baseReleaseId: release.releaseId,
  releaseId: 'draft-' + randomUUID(),
  scope: { kind: 'public' },
  basePublicReleaseId: null,
  contractPolicy: null,
  prices: [price({ id: randomUUID(), logicalKey: 'new-price', rate: '3' })],
  ...overrides,
})
const compiler = new DocumentReleaseCompiler(source)

describe('다음 버전 릴리스 컴파일', () => {
  it('기반 버전 모델 목록의 모델 ID를 반환하고, 없는 기반 버전은 빈 목록이다', async () => {
    // Act and Assert
    expect((await compiler.knownModelIds(release.releaseId)).has('gpt-5-4')).toBe(true)
    expect((await compiler.knownModelIds('missing')).size).toBe(0)
  })

  it('형식 2 공개 기반에 가격 항목을 더해 형식 3 문서를 만들고, 계산에 연결되지 않은 항목은 사용 키에 넣지 않는다', async () => {
    // Arrange
    const next = request()

    // Act
    const result = await compiler.compile(next)

    // Assert
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.release.usedLogicalKeys).toEqual([])
    expect(result.release.releaseDocument).toMatchObject({
      schemaVersion: 3,
      releaseId: next.releaseId,
      publication: {
        scope: { kind: 'public' },
        referenceRevisionIds: [next.prices[0]!.id],
      },
    })
    expect(result.release.modelCatalogDocument).toMatchObject({ releaseId: next.releaseId })
  })

  it('대안의 계산 가격 선택이 사용하는 논리 키는 새 개정으로 바꾸고, 사용 키로 기록한다', async () => {
    // Arrange
    const changed = price({ id: randomUUID(), logicalKey: 'input', rate: '2.5' })

    // Act
    const result = await compiler.compile(
      request({ baseReleaseId: MODERN, prices: [changed, output] }),
    )

    // Assert
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.release.usedLogicalKeys).toEqual(['input', 'output'])
    const option = (
      result.release.releaseDocument as {
        deploymentOptions: { id: string; priceSelection?: { revisions: { id: string }[] } }[]
      }
    ).deploymentOptions.find((item) => item.id === apiOption.id)!
    expect(option.priceSelection!.revisions.map((revision) => revision.id)).toEqual([
      changed.id,
      OUTPUT_ID,
    ])
  })

  it('같은 대안·모델의 다른 공급업체 가격은 대안의 가격 선택에 추가하고, 기본 공급업체 조건과 같거나 모델이 다른 가격은 추가하지 않는다(2D 7-5)', async () => {
    // Arrange
    const groqInput = price({
      id: randomUUID(),
      logicalKey: 'groq-input',
      provider: 'Groq',
      channel: 'partner_api',
      rate: '1',
    })
    const groqOutput = price({
      id: randomUUID(),
      logicalKey: 'groq-output',
      provider: 'Groq',
      channel: 'partner_api',
      dimension: 'output_token',
      rate: '3',
    })
    const sameVendor = price({ id: randomUUID(), logicalKey: 'openai-batch-note', rate: '2' })
    const otherModel = price({
      id: randomUUID(),
      logicalKey: 'other-model',
      provider: 'Groq',
      channel: 'partner_api',
      modelId: 'other-model',
      rate: '1',
    })

    // Act
    const result = await compiler.compile(
      request({
        baseReleaseId: MODERN,
        prices: [input, output, groqInput, groqOutput, sameVendor, otherModel],
      }),
    )

    // Assert
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.release.usedLogicalKeys).toEqual(['groq-input', 'groq-output', 'input', 'output'])
    const option = (
      result.release.releaseDocument as {
        deploymentOptions: {
          id: string
          priceSelection?: { query: { provider: string }; revisions: { id: string }[] }
        }[]
      }
    ).deploymentOptions.find((item) => item.id === apiOption.id)!
    expect(option.priceSelection!.query.provider).toBe('OpenAI')
    expect(option.priceSelection!.revisions.map((revision) => revision.id)).toEqual([
      INPUT_ID,
      OUTPUT_ID,
      groqInput.id,
      groqOutput.id,
    ])
  })

  it('계산에 사용하는 가격 항목을 빼거나, 대안과 모델이 다른 가격으로 바꾸면 컴파일 실패로 알린다', async () => {
    // Act
    const removed = await compiler.compile(request({ baseReleaseId: MODERN, prices: [output] }))
    const mismatched = await compiler.compile(
      request({
        baseReleaseId: MODERN,
        prices: [price({ id: randomUUID(), logicalKey: 'input', modelId: 'gpt-5-5' }), output],
      }),
    )

    const otherTier = await compiler.compile(
      request({
        baseReleaseId: MODERN,
        prices: [
          price({ id: randomUUID(), logicalKey: 'input', market: { serviceTier: 'priority' } }),
          output,
        ],
      }),
    )

    // Assert
    expect(removed).toEqual({ ok: false, detail: expect.stringContaining('input') })
    expect(mismatched).toMatchObject({ ok: false })
    expect(otherTier).toEqual({ ok: false, detail: expect.stringContaining('시장 차원') })
  })

  it('목록의 계산 가격 행은 새 개정의 ID와 계산 단가로 바꾸고, 과거 기록과 묶음 평균은 그대로 보존한다', async () => {
    // Arrange
    const changed = price({ id: randomUUID(), logicalKey: 'input', rate: '2.5' })

    // Act
    const result = await compiler.compile(
      request({ baseReleaseId: MODERN, prices: [changed, output] }),
    )

    // Assert
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const records = (result.release.modelCatalogDocument as { priceRecords: object[] }).priceRecords
    expect(records).toEqual([
      expect.objectContaining({
        recordPurpose: 'calculation',
        priceRevisionId: changed.id,
        outputPriceRevisionId: OUTPUT_ID,
        inputPerMillion: '2.5',
        outputPerMillion: '8',
      }),
      expect.objectContaining({
        recordPurpose: 'historical',
        priceRevisionId: INPUT_ID,
        inputPerMillion: '2',
      }),
      expect.objectContaining({ recordPurpose: 'bundle_average', inputPerMillion: '3' }),
    ])
  })

  it('기반 버전에서 같은 계산 개정의 목록 단가가 계산 단가와 다르면 컴파일하지 않는다', async () => {
    // Act
    const result = await compiler.compile(
      request({
        baseReleaseId: INCONSISTENT,
        prices: [input, output, price({ id: randomUUID(), logicalKey: 'other', rate: '1' })],
      }),
    )

    // Assert
    expect(result).toMatchObject({ ok: false })
  })

  it('조직 계약은 모든 대안에 계약 가격 선택이 필요하므로, 가격 선택이 없는 기반 버전으로는 컴파일하지 않는다', async () => {
    // Act
    const result = await compiler.compile(
      request({
        scope: { kind: 'organization', organizationId: '00000000-0000-4000-8000-000000000201' },
        basePublicReleaseId: release.releaseId,
        contractPolicy: 'contract_required',
      }),
    )

    // Assert
    expect(result).toMatchObject({ ok: false })
  })
})

describe('대표 영향 계산', () => {
  const estimator = new EngineImpactEstimator(source, new Sha256Hasher())

  it('기본 예시 시나리오의 변경 전후 누적 금액을 계산하고, 계산에 반영하지 못한 변경 항목이 있으면 불완전으로 표시한다', async () => {
    // Arrange
    const compiled = await compiler.compile(request())
    if (!compiled.ok) throw new Error(compiled.detail)

    // Act
    const impact = await estimator.estimate({
      baseReleaseId: release.releaseId,
      compiled: compiled.release,
      changedLogicalKeys: ['new-price'],
    })

    // Assert
    expect(impact.complete).toBe(false)
    expect(impact.uncoveredLogicalKeys).toEqual(['new-price'])
    expect(impact.scenarios).toHaveLength(1)
    const [scenario] = impact.scenarios
    expect(scenario!.before).not.toBeNull()
    expect(scenario!.after).toBe(scenario!.before)
  })

  it('변경 항목이 모두 계산 가격 선택에 연결되고 금액을 계산하면 완전한 영향이다', async () => {
    // Arrange
    const changed = price({ id: randomUUID(), logicalKey: 'input', rate: '2.5' })
    const compiled = await compiler.compile(
      request({ baseReleaseId: MODERN, prices: [changed, output] }),
    )
    if (!compiled.ok) throw new Error(compiled.detail)

    // Act
    const impact = await estimator.estimate({
      baseReleaseId: MODERN,
      compiled: compiled.release,
      changedLogicalKeys: ['input'],
    })

    // Assert
    expect(impact).toMatchObject({ complete: true, uncoveredLogicalKeys: [] })
  })
})
