import { describe, expect, it } from 'vitest'
import {
  crossCheckAggregatorPrices,
  crossCheckKeyOf,
  type AggregatorObservation,
  type CrossCheckPrice,
} from '@/application/platform/catalog/cross-check-aggregators'

const primary = (provider: string, model: string, rate: string): CrossCheckPrice => ({
  provider,
  model,
  dimension: 'input_token',
  rate,
})
const observed = (
  aggregator: AggregatorObservation['aggregator'],
  provider: string,
  model: string,
  rate: string,
): AggregatorObservation => ({ aggregator, provider, model, dimension: 'input_token', rate })

describe('집계기 교차 검증(2D 7-4, Test 7.10)', () => {
  it('공급업체와 모델 이름의 표기 차이를 같은 비교 키로 정규화한다', () => {
    // Act and Assert
    expect(crossCheckKeyOf('DeepInfra', 'openai/gpt-oss-120b', 'input_token')).toBe(
      crossCheckKeyOf('Deep Infra', 'gpt-oss-120b', 'input_token'),
    )
    expect(crossCheckKeyOf('Anthropic', 'claude-opus-5.5', 'output_token')).toBe(
      crossCheckKeyOf('anthropic', 'claude-opus-5-5', 'output_token'),
    )
    expect(crossCheckKeyOf('AWS', 'gpt-oss-120b', 'input_token')).toBe(
      crossCheckKeyOf('bedrock', 'openai.gpt-oss-120b', 'input_token'),
    )
    expect(crossCheckKeyOf('AWS', 'claude-opus-5-5', 'input_token')).toBe(
      crossCheckKeyOf('amazon-bedrock', 'global.anthropic.claude-opus-5-5', 'input_token'),
    )
    expect(crossCheckKeyOf('fireworks_ai', 'gpt-oss-120b', 'input_token')).toBe(
      crossCheckKeyOf('Fireworks', 'gpt-oss-120b', 'input_token'),
    )
  })

  it('1차 값과 집계기 값의 차이가 20%를 넘으면 경고하고, 20% 이하이면 경고하지 않는다', () => {
    // Arrange
    const prices = [primary('SambaNova', 'gpt-oss-120b', '0.22')]
    const observations = [
      observed('openrouter', 'sambanova', 'gpt-oss-120b', '0.14'),
      observed('litellm', 'sambanova', 'gpt-oss-120b', '0.22'),
      observed('models-dev', 'sambanova', 'gpt-oss-120b', '0.264'),
    ]

    // Act
    const report = crossCheckAggregatorPrices(prices, observations)

    // Assert
    expect(report.warnings).toEqual([
      {
        key: crossCheckKeyOf('SambaNova', 'gpt-oss-120b', 'input_token'),
        provider: 'SambaNova',
        model: 'gpt-oss-120b',
        dimension: 'input_token',
        aggregator: 'openrouter',
        primaryRate: '0.22',
        aggregatorRate: '0.14',
        differenceRate: '-0.363636',
      },
    ])
    expect(report.counts).toEqual({
      compared: 3,
      warnings: 1,
      references: 0,
      unresolved: 0,
    })
  })

  it('지역별 1차 값이 여러 개이면 가장 가까운 값과 비교한다', () => {
    // Arrange
    const prices = [primary('AWS', 'gpt-oss-120b', '0.15'), primary('AWS', 'gpt-oss-120b', '0.18')]

    // Act
    const report = crossCheckAggregatorPrices(prices, [
      observed('litellm', 'bedrock', 'gpt-oss-120b', '0.18'),
    ])

    // Assert
    expect(report.warnings).toEqual([])
  })

  it('1차 출처가 없는 공급업체는 집계기 2곳 이상의 값이 같을 때만 집계기 기준 가격을 만든다', () => {
    // Arrange
    const prices = [primary('Cerebras', 'llama-3.3-70b', '0.85')]
    const observations = [
      observed('litellm', 'together_ai', 'Llama-3.3-70B', '0.88'),
      observed('models-dev', 'togetherai', 'llama-3.3-70b', '0.880'),
      observed('openrouter', 'together', 'llama-3.3-70b', '0.9'),
      observed('litellm', 'groq', 'llama-3.3-70b', '0.59'),
      observed('models-dev', 'groq', 'llama-3.3-70b', '0.79'),
      observed('litellm', 'baseten', 'llama-3.3-70b', '0.7'),
    ]

    // Act
    const report = crossCheckAggregatorPrices(prices, observations)

    // Assert
    expect(report.references).toEqual([
      {
        key: crossCheckKeyOf('together', 'llama-3.3-70b', 'input_token'),
        provider: 'together_ai',
        model: 'Llama-3.3-70B',
        dimension: 'input_token',
        rate: '0.88',
        aggregators: ['litellm', 'models-dev'],
        priceKind: 'aggregator',
      },
    ])
    expect(report.unresolved.map(({ provider, rates }) => [provider, rates])).toEqual([
      [
        'groq',
        [
          { aggregator: 'litellm', rate: '0.59' },
          { aggregator: 'models-dev', rate: '0.79' },
        ],
      ],
    ])
  })

  it('0원 1차 값은 비교하지 않고, 경고는 비교 키 순서이며, 같은 수의 집계기가 일치한 값이 둘이면 낮은 값을 사용한다', () => {
    // Arrange
    const prices = [
      primary('Zeta', 'llama-3.3-70b', '1'),
      primary('Alpha', 'llama-3.3-70b', '1'),
      primary('Free', 'gpt-oss-120b', '0'),
    ]
    const observations = [
      observed('litellm', 'zeta', 'llama-3.3-70b', '2'),
      observed('litellm', 'alpha', 'llama-3.3-70b', '2'),
      observed('litellm', 'groq', 'llama-3.3-70b', '0.7'),
      observed('models-dev', 'groq', 'llama-3.3-70b', '0.7'),
      observed('openrouter', 'groq', 'llama-3.3-70b', '0.5'),
      observed('shadeform', 'groq', 'llama-3.3-70b', '0.5'),
      observed('litellm', 'free', 'gpt-oss-120b', '0.1'),
    ]

    // Act
    const report = crossCheckAggregatorPrices(prices, observations)

    // Assert
    expect(report.warnings.map(({ provider }) => provider)).toEqual(['Alpha', 'Zeta'])
    expect(report.references.map(({ provider, rate }) => [provider, rate])).toEqual([
      ['groq', '0.5'],
    ])
  })

  it('수동 확인 대상의 값은 집계기 이름 순서이고, 같은 집계기의 값은 낮은 값부터 기록한다', () => {
    // Act
    const report = crossCheckAggregatorPrices(
      [primary('Cerebras', 'llama-3.3-70b', '0.85')],
      [
        observed('models-dev', 'groq', 'llama-3.3-70b', '0.79'),
        observed('litellm', 'groq', 'llama-3.3-70b', '0.6'),
        observed('litellm', 'groq', 'llama-3.3-70b', '0.59'),
      ],
    )

    // Assert
    expect(report.unresolved[0]!.rates).toEqual([
      { aggregator: 'litellm', rate: '0.59' },
      { aggregator: 'litellm', rate: '0.6' },
      { aggregator: 'models-dev', rate: '0.79' },
    ])
  })

  it('해석할 수 없는 단가는 비교하지 않는다', () => {
    // Act
    const report = crossCheckAggregatorPrices(
      [primary('Cerebras', 'gpt-oss-120b', '0.35')],
      [
        observed('litellm', 'cerebras', 'gpt-oss-120b', '0.04999999999999999'),
        observed('models-dev', 'cerebras', 'gpt-oss-120b', '1e-7'),
      ],
    )

    // Assert
    expect(report.counts.compared).toBe(0)
  })

  it('1차 가격이 있는 모델만 기록하므로, 대시보드가 다루지 않는 모델의 집계기 값은 기록하지 않는다', () => {
    // Act
    const report = crossCheckAggregatorPrices(
      [primary('Cerebras', 'gpt-oss-120b', '0.35')],
      [
        observed('litellm', 'aihubmix', 'claude-opus-5', '5'),
        observed('models-dev', 'aihubmix', 'claude-opus-5', '5'),
        observed('litellm', 'groq', 'llama-3.3-70b', '0.59'),
        observed('models-dev', 'groq', 'llama-3.3-70b', '0.79'),
      ],
    )

    // Assert
    expect(report.references).toEqual([])
    expect(report.unresolved).toEqual([])
  })

  it('같은 집계기의 값이 여러 번 일치해도 집계기 1곳으로 센다', () => {
    // Act
    const report = crossCheckAggregatorPrices(
      [primary('Cerebras', 'llama-3.3-70b', '0.85')],
      [
        observed('litellm', 'groq', 'llama-3.3-70b', '0.59'),
        observed('litellm', 'groq', 'llama-3.3-70b', '0.59'),
      ],
    )

    // Assert
    expect(report.references).toEqual([])
  })

  it('교차 검증 결과는 경고, 집계기 기준 가격, 수동 확인 대상만 담고 발행 후보를 만들지 않는다', () => {
    // Act
    const report = crossCheckAggregatorPrices(
      [primary('Cerebras', 'gpt-oss-120b', '0.35')],
      [
        observed('litellm', 'cerebras', 'gpt-oss-120b', '0.35'),
        observed('litellm', 'groq', 'gpt-oss-120b', '0.15'),
        observed('models-dev', 'groq', 'gpt-oss-120b', '0.15'),
      ],
    )

    // Assert
    expect(Object.keys(report).sort()).toEqual(['counts', 'references', 'unresolved', 'warnings'])
    expect(report.references.every(({ priceKind }) => priceKind === 'aggregator')).toBe(true)
  })
})
