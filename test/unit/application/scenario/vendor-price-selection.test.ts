import { describe, expect, it } from 'vitest'
import type { ScenarioInput, VendorPriceSelectionInput } from '@/application/dtos/scenario-input'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { buildScenarioModel } from '@/application/scenario/scenario-model'
import { validateScenarioFields } from '@/application/scenario/scenario-validation'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import { syntheticRelease, syntheticScenario } from '../../../support/application'
import { priceRevisionInput } from '../../../support/price-revision'

const query = {
  scope: { kind: 'public' as const },
  modelId: 'gpt-4-1',
  optionId: 'api-basic',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  valuationDate: '2026-09-28',
}

/** api-basic의 가격 선택에 기본 공급업체(OpenAI)와 다른 공급업체(Groq, 서울 리전·fp8) 가격을 함께 둔다. */
function release() {
  const base = syntheticRelease()
  const groq = {
    ...query,
    provider: 'Groq',
    channel: 'partner_api',
    region: 'ap-northeast-2',
    market: { quantization: 'fp8' },
  }
  return syntheticRelease({
    options: base.options.map((option) =>
      option.kind === 'api' && option.id === query.optionId
        ? {
            ...option,
            pricing: {},
            priceSelection: {
              query,
              revisions: [
                priceRevisionInput({ ...query, id: 'openai-input', rate: '0.000002' }),
                priceRevisionInput({
                  ...query,
                  id: 'openai-output',
                  dimension: 'output_token',
                  rate: '0.000008',
                }),
                priceRevisionInput({ ...groq, id: 'groq-input', rate: '0.000001' }),
                priceRevisionInput({
                  ...groq,
                  id: 'groq-output',
                  dimension: 'output_token',
                  rate: '0.000003',
                }),
              ],
            },
          }
        : option,
    ),
  })
}

function scenario(selections?: readonly VendorPriceSelectionInput[]): ScenarioInput {
  const base = syntheticScenario()
  return {
    ...base,
    schemaVersion: 5,
    references: {
      publicReleaseId: base.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-09-28',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      ...(selections === undefined ? {} : { vendorPriceSelections: selections }),
    },
  }
}

function apiBasic(input: ScenarioInput): DeploymentOption {
  const option = buildScenarioModel(input, release()).options.find(({ id }) => id === 'api-basic')
  if (option === undefined) throw new Error('api-basic 대안이 없다.')
  return option
}

function resolvedId(option: DeploymentOption, dimension: 'input_token' | 'output_token') {
  if (option.kind !== 'api' || option.priceSelection === undefined) return null
  const price = resolvePrice(
    { ...option.priceSelection.query, dimension },
    option.priceSelection.revisions,
  )
  return price.status === 'resolved' ? price.price.id : price.code
}

const vendorIssues = (input: ScenarioInput) =>
  validateScenarioFields(input, release())
    .filter(({ path }) => path.startsWith('references.vendorPriceSelections'))
    .map(({ path, code }) => `${path}:${code}`)

describe('형식 5의 공급업체 가격 선택(2D 7-5, Test 7.14)', () => {
  it('선택한 가격 개정의 공급업체·판매 경로·리전·시장 차원으로 입력·출력 단가를 해석한다', () => {
    // Act
    const option = apiBasic(scenario([{ optionId: 'api-basic', priceRevisionId: 'groq-input' }]))

    // Assert
    expect(resolvedId(option, 'input_token')).toBe('groq-input')
    expect(resolvedId(option, 'output_token')).toBe('groq-output')
    expect(option.kind === 'api' && option.priceSelection?.query).toMatchObject({
      provider: 'Groq',
      channel: 'partner_api',
      region: 'ap-northeast-2',
      market: { quantization: 'fp8' },
    })
  })

  it('선택이 없거나, 빈 목록이거나, 대안에 없는 개정이면 발행한 기본 조회 조건을 그대로 사용한다', () => {
    // Act
    const without = apiBasic(scenario())
    const empty = apiBasic(scenario([]))
    const unknown = apiBasic(scenario([{ optionId: 'api-basic', priceRevisionId: 'missing' }]))

    // Assert
    for (const option of [without, empty, unknown]) {
      expect(resolvedId(option, 'input_token')).toBe('openai-input')
      expect(option.kind === 'api' && option.priceSelection?.query).toEqual(
        expect.objectContaining({ provider: 'OpenAI', channel: 'native_api', region: null }),
      )
    }
    expect(vendorIssues(scenario([]))).toEqual([])
  })

  it('없는 대안, 가격 선택이 없는 대안, 대안에 없는 개정, 같은 대안의 중복 선택을 입력 문제로 거부한다', () => {
    // Act
    const issues = vendorIssues(
      scenario([
        { optionId: 'missing-option', priceRevisionId: 'groq-input' },
        { optionId: 'api-flagship', priceRevisionId: 'groq-input' },
        { optionId: 'api-basic', priceRevisionId: 'unknown-revision' },
        { optionId: 'api-basic', priceRevisionId: 'groq-input' },
      ]),
    )

    // Assert
    expect(issues).toEqual([
      'references.vendorPriceSelections.missing-option:VENDOR_PRICE_NOT_FOUND',
      'references.vendorPriceSelections.api-flagship:VENDOR_PRICE_NOT_FOUND',
      'references.vendorPriceSelections.api-basic:DUPLICATE',
    ])
  })

  it('출력 단가 개정을 선택해도 같은 공급업체의 입력 단가를 해석하고, 정규화는 대안 ID 순서로 정렬한다', () => {
    // Act
    const option = apiBasic(scenario([{ optionId: 'api-basic', priceRevisionId: 'groq-output' }]))
    const normalized = normalizeStoredScenarioInput(
      scenario([
        { optionId: 'api-flagship', priceRevisionId: 'b' },
        { optionId: 'api-basic', priceRevisionId: 'a' },
      ]),
    )

    // Assert
    expect(resolvedId(option, 'input_token')).toBe('groq-input')
    expect(normalized.references?.vendorPriceSelections?.map(({ optionId }) => optionId)).toEqual([
      'api-basic',
      'api-flagship',
    ])
  })
})
