import { describe, expect, it } from 'vitest'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import type { ExperimentSettingsInput } from '@/application/dtos/scenario-input'
import type { ScenarioOverviewDto } from '@/application/dtos/scenario-overview'
import {
  experimentEvidence,
  isSynergy,
  type ExperimentEvidenceTarget,
} from '@/presentation/view-models/experiment-evidence'
import { experimentsFixture, OVERLAPPING_EXPERIMENTS } from '../../../support/presentation'

function labelsOf(overview: ScenarioOverviewDto) {
  return {
    period: (periodId: string) =>
      overview.periods.find((item) => item.periodId === periodId)?.label ?? periodId,
    option: (optionId: string) =>
      overview.options.find((item) => item.optionId === optionId)?.name ?? optionId,
    range: '1년차~2년차 누적',
    workload: (workloadId: string) =>
      overview.workloads.find((item) => item.workloadId === workloadId)?.name ?? workloadId,
  }
}

async function evidenceOf(
  target: ExperimentEvidenceTarget,
  experiments: ExperimentSettingsInput = OVERLAPPING_EXPERIMENTS,
) {
  const { overview, view } = await experimentsFixture(experiments)
  return { view, evidence: experimentEvidence(view, target, labelsOf(overview)) }
}

const headings = (sections: readonly { readonly heading: string }[]) =>
  sections.map(({ heading }) => heading)

describe('experimentEvidence', () => {
  it('기준 시나리오 합계는 기간마다 대안별 금액의 근거를 보여주고 마지막에 누적 산식을 둔다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('base')

    // Assert
    expect(evidence.title).toBe('기준 시나리오 합계 근거')
    expect(evidence.note).toBeUndefined()
    const optionSections = view.base.periods.flatMap((period) => period.options)
    expect(evidence.sections).toHaveLength(optionSections.length + 1)
    const gpu = evidence.sections.find(({ heading }) => heading === '1년차 · GPU 임대')
    expect(gpu?.evidence.map(({ formulaId }) => formulaId)).toEqual([
      'capacity.gpu_count',
      'self_host.gpu_rent',
    ])
    const cumulative = evidence.sections.at(-1)
    expect(cumulative?.heading).toBe('기준 시나리오 1년차~2년차 누적')
    expect(cumulative?.cost).toEqual(view.base.cumulative)
    expect(cumulative?.evidence.map(({ formulaId }) => formulaId)).toEqual(['tco.cumulative'])
  })

  it('실험 하나의 결과는 차이 산식, 실험을 적용한 합계의 근거, 기준 시나리오의 누적 근거를 보여준다', async () => {
    // Act
    const { view, evidence } = await evidenceOf({ kind: 'prompt_caching' })

    // Assert
    expect(evidence.title).toBe('캐시 사용 실험 결과 근거')
    expect(evidence.note).toBe('차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액')
    const flagship = evidence.sections.find(({ heading }) => heading === '1년차 · API api-flagship')
    // 캐시 사용 실험을 적용한 agent의 토큰 비용은 할인 산식으로 계산한다.
    expect(flagship?.evidence.map(({ formulaId }) => formulaId)).toEqual([
      'api.token_cost_discounted',
    ])
    const outcome = view.experiments.find(({ kind }) => kind === 'prompt_caching')?.outcome
    expect(evidence.sections.slice(-2).map(({ heading, cost }) => [heading, cost])).toEqual([
      ['캐시 사용 실험 적용 1년차~2년차 누적', outcome?.cumulative],
      ['기준 시나리오 1년차~2년차 누적', view.base.cumulative],
    ])
  })

  it('모든 실험 적용 합계는 결합 결과의 기간별 대안 금액과 누적 산식을 보여준다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('combined')

    // Assert
    expect(evidence.title).toBe('모든 실험 적용 합계 근거')
    expect(evidence.sections.at(-1)).toMatchObject({
      heading: '모든 실험 적용 1년차~2년차 누적',
      cost: view.combined?.cumulative,
    })
  })

  it('결합 차이는 차이 산식과 결합 결과, 기준 시나리오의 누적 근거를 보여준다', async () => {
    // Act
    const { view, evidence } = await evidenceOf('difference')

    // Assert
    expect(evidence.title).toBe('결합 차이 근거')
    expect(evidence.note).toBe('결합 차이 = 모든 실험 적용 누적 금액 − 기준 시나리오 누적 금액')
    expect(evidence.sections.map(({ heading, cost }) => [heading, cost])).toEqual([
      ['모든 실험 적용 1년차~2년차 누적', view.combined?.cumulative],
      ['기준 시나리오 1년차~2년차 누적', view.base.cumulative],
    ])
  })

  it('실험 간 중복 효과는 산식과 결합 결과, 실험별, 기준 시나리오의 누적 근거를 보여준다', async () => {
    // Act
    const { evidence } = await evidenceOf('overlap')

    // Assert
    expect(evidence.title).toBe('실험 간 중복 효과 근거')
    expect(evidence.note).toBe(
      '중복 효과 = 결합 차이 − 실험별 차이 합계이고, 실험별 차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액이다. 값이 음수이면 결합 절감액이 실험별 절감액의 합보다 크므로 상승 효과로 표시한다.',
    )
    expect(headings(evidence.sections)).toEqual([
      '모든 실험 적용 1년차~2년차 누적',
      '캐시 사용 실험 적용 1년차~2년차 누적',
      '배치 처리 실험 적용 1년차~2년차 누적',
      '기준 시나리오 1년차~2년차 누적',
    ])
  })

  it('실험 간 중복 효과가 음수이면 상승 효과의 근거로 제목을 바꾼다', async () => {
    // Arrange
    const { overview, view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined
    if (combined === undefined) throw new Error('결합 결과가 없다')
    const synergy: ExperimentsViewDto = {
      ...view,
      combined: {
        ...combined,
        overlap: { status: 'calculated', value: { amount: '-100', currency: 'USD' } },
      },
    }

    // Act
    const evidence = experimentEvidence(synergy, 'overlap', labelsOf(overview))

    // Assert
    expect(isSynergy(synergy.combined)).toBe(true)
    expect(isSynergy(view.combined)).toBe(false)
    expect(evidence.title).toBe('실험 간 상승 효과 근거')
  })

  it('실험별 차이 합계는 실제로 계산한 시나리오가 아니므로 산식과 실험별, 기준 시나리오의 누적 근거를 보여준다', async () => {
    // Act
    const { evidence } = await evidenceOf('sum')

    // Assert
    expect(evidence.title).toBe('실험별 차이 합계 근거')
    expect(evidence.note).toBe(
      '실험별 차이 합계는 실험마다 (실험 적용 누적 금액 − 기준 시나리오 누적 금액)을 더한 값이다. 실제로 계산한 시나리오가 아니다.',
    )
    expect(headings(evidence.sections)).toEqual([
      '캐시 사용 실험 적용 1년차~2년차 누적',
      '배치 처리 실험 적용 1년차~2년차 누적',
      '기준 시나리오 1년차~2년차 누적',
    ])
  })

  it('업무 금액은 기준 시나리오, 실험별, 결합 결과의 기간별 금액과 근거를 보여주고 나눈 요청을 표시한다', async () => {
    // Act
    const { view, evidence } = await evidenceOf(
      { workloadId: 'agent' },
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      },
    )

    // Assert
    expect(evidence.title).toBe('업무 agent 실험별 금액 근거')
    expect(evidence.note).toBe(
      '업무 누적 금액은 기간별 금액의 합이다. 실험별 차이 = 실험을 적용한 업무 누적 금액 − 기준 시나리오의 업무 누적 금액이다.',
    )
    expect(headings(evidence.sections)).toEqual([
      '기준 시나리오 · 1년차 · API api-flagship',
      '기준 시나리오 · 2년차 · API api-flagship',
      '모델 구성 · 1년차 · API api-flagship',
      '모델 구성 · 1년차 · API api-balanced(나눈 요청)',
      '모델 구성 · 2년차 · API api-flagship',
      '모델 구성 · 2년차 · API api-balanced(나눈 요청)',
      '모든 실험 적용 · 1년차 · API api-flagship',
      '모든 실험 적용 · 1년차 · API api-balanced(나눈 요청)',
      '모든 실험 적용 · 2년차 · API api-flagship',
      '모든 실험 적용 · 2년차 · API api-balanced(나눈 요청)',
    ])
    const agent = view.workloads.find(({ workloadId }) => workloadId === 'agent')
    expect(evidence.sections[0]).toEqual({
      heading: '기준 시나리오 · 1년차 · API api-flagship',
      cost: agent?.basePeriods[0]?.cost,
      evidence: agent?.basePeriods[0]?.evidence,
    })
  })
})
