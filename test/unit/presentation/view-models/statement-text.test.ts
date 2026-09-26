import { describe, expect, it } from 'vitest'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { statementText, statementContextOf } from '@/presentation/view-models/statement-text'
import {
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  syntheticRelease,
  syntheticScenario,
  withWorkload,
} from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'
import { d } from '../../../support/values'

async function textsOf(
  scenario = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const { overview, summary } = await summaryFixture(scenario, release)
  const context = statementContextOf(summary, overview)
  return summary.statements.map((statement) => statementText(statement, context))
}

/** 처리량 가정에 따라 선택 조합과 기준안의 우열이 바뀌는 기준정보다. */
function throughputSensitiveRelease(): ScopedRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    gpuSizing: {
      ...base.gpuSizing,
      throughput: { value: d('10000000'), source: 'estimated', sourceRef: 'Sheet!T1' },
    },
    options: base.options.map((option) =>
      option.id === 'gpu-rental' && option.kind === 'gpu' && option.acquisition.kind === 'rental'
        ? {
            ...option,
            acquisition: {
              ...option.acquisition,
              prices: [{ pricingCondition: 'reserved_1_year', pricePerGpu: d('0.01') }],
            },
          }
        : option,
    ),
    defaults: {
      ...base.defaults,
      crossover: { ...base.defaults.crossover, thresholdStep: d('1000000') },
    },
  })
}

describe('statementText', () => {
  it('결론 표시 조건을 충족하면 질문마다 결론 문장을 만든다', async () => {
    // Act
    const [budget, mix, savings] = await textsOf()

    // Assert
    expect(budget).toMatchObject({
      status: '결론',
      headline: '선택 조합의 1년차~2년차 누적 예상 비용은 $35.5K이다.',
      reasons: [],
    })
    expect(mix?.headline).toBe(
      '업무별로 선택한 배포 방식 조합의 1년차~2년차 누적 예상 비용은 $35.5K이며 기준안보다 $16.4K(86.2%) 높다.',
    )
    expect(savings?.headline).toBe(
      '선택 조합은 기준안보다 1년차~2년차 누적 예상 비용이 $16.4K(86.2%) 높아 비용 절감 기회가 없다.',
    )
  })

  it('선택 조합을 업무와 배포 방식 목록으로 제공한다', async () => {
    // Act
    const [, mix] = await textsOf()

    // Assert
    expect(mix?.selection).toEqual([
      '업무 chat: API api-basic',
      '업무 analysis: GPU 임대',
      '업무 agent: API api-flagship',
    ])
  })

  it('처리량 조건이 있으면 조건부 결론과 조건 문장을 만든다', async () => {
    // Act
    const [budget, mix, savings] = await textsOf(syntheticScenario(), throughputSensitiveRelease())

    // Assert
    expect(mix).toMatchObject({
      status: '조건부 결론',
      conditions: ['GPU당 월 처리량이 13M 토큰 미만일 때 이 비교 결과가 유지된다(GPU 임대).'],
      reasons: ['GPU 처리량이 추정값인 대안: GPU 임대'],
    })
    expect(savings?.headline).toContain('비용이')
    expect(budget?.conditions).toEqual([])
  })

  it('응답 속도를 확인하지 못한 업무가 있으면 조건부 결론과 사유를 만든다', async () => {
    // Act
    const [budget] = await textsOf(
      withWorkload(syntheticScenario(), 'chat', { responseTarget: RESPONSE_TARGET_50 }),
    )

    // Assert
    expect(budget).toMatchObject({
      status: '조건부 결론',
      reasons: ['응답 속도를 확인하지 못한 업무: 업무 chat'],
    })
  })

  it('좌석형 대안을 선택하면 사용량 한도 조건을 대안 이름으로 설명한다', async () => {
    // Act
    const [budget] = await textsOf(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      releaseWithSeatOption(),
    )

    // Assert
    expect(budget?.status).toBe('조건부 결론')
    expect(budget?.reasons).toContain(
      '사용량 한도 안의 비용만 산정한 좌석형 대안: 팀 좌석 구독. 한도를 넘는 사용량은 추가 비용이 생길 수 있다.',
    )
  })

  it('결론 표시 조건을 충족하지 않으면 결론 대신 비교 결과와 사유를 만든다', async () => {
    // Act
    const [budget, mix] = await textsOf(
      withWorkload(syntheticScenario(), 'chat', { requiredTier: null }),
    )

    // Assert
    expect(mix).toMatchObject({
      status: '비교 결과',
      headline:
        '결론을 표시하지 않는다. 비교 결과: 선택 조합 $35.5K, 기준안 $19.1K(1년차~2년차 누적).',
      reasons: ['품질 조건을 설정하지 않은 업무: 업무 chat'],
    })
    expect(budget?.headline).toBe(
      '결론을 표시하지 않는다. 비교 결과: 선택 조합 1년차~2년차 누적 예상 비용 $35.5K.',
    )
  })

  it('미산정 비용은 비교 결과에서도 금액 대신 미산정으로 표시한다', async () => {
    // Act
    const [, mix] = await textsOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(mix?.headline).toBe(
      '결론을 표시하지 않는다. 비교 결과: 선택 조합 미산정, 기준안 $19.1K(1년차~2년차 누적).',
    )
    expect(mix?.reasons).toEqual(['비용을 산정하지 못한 업무: 업무 analysis'])
  })

  it('비교 조건이 다르면 다른 항목을 사유로 설명한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const release = syntheticRelease({
      options: base.options.map((option) =>
        option.id === 'gpu-rental'
          ? {
              ...option,
              recurringCosts: [{ component: 'personnel', basis: 'per_month', amount: d('10') }],
            }
          : option,
      ),
    })

    // Act
    const [, mix] = await textsOf(syntheticScenario(), release)

    // Assert
    expect(mix?.reasons).toEqual(['비교 조건이 다른 항목: 비용 포함 범위'])
  })

  it('기준안보다 저렴하면 비용 절감 기회로 설명한다', async () => {
    // Act
    const [, , savings] = await textsOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
        baselineSelection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(savings?.headline).toBe(
      '선택 조합은 기준안보다 1년차~2년차 누적 예상 비용이 $16.4K(46.3%) 낮다.',
    )
  })

  it('문장에는 금지 표현이 없다', async () => {
    // Act
    const serialized = JSON.stringify([
      ...(await textsOf()),
      ...(await textsOf(syntheticScenario(), throughputSensitiveRelease())),
      ...(await textsOf(withWorkload(syntheticScenario(), 'chat', { requiredTier: null }))),
    ])

    // Assert
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(serialized).not.toContain(expression)
    }
  })
})
