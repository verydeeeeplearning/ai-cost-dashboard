import { describe, expect, it } from 'vitest'
import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import type {
  ExperimentResultDto,
  ExperimentsViewDto,
  ExperimentWorkloadPeriodDto,
} from '@/application/dtos/experiments-view'
import type { ExperimentSettingsInput, ScenarioInput } from '@/application/dtos/scenario-input'
import type {
  ScopedRelease,
  SeatOptionTemplate,
} from '@/application/reference-data/reference-release'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import type { ExperimentKind } from '@/domain/services/experiment'
import {
  EQUAL_WORKLOAD_ALLOCATION,
  SOLE_WORKLOAD_ALLOCATION,
} from '@/domain/services/shared-infrastructure'
import {
  convertedToKrw,
  FakeHasher,
  FakeReferenceDataRepository,
  measuredCurve,
  releaseWithDiscounts,
  releaseWithSeatOption,
  RESPONSE_TARGET_50,
  SEAT_OPTION,
  syntheticRelease,
  syntheticScenario,
  taskScenario,
  taskSetRelease,
  withoutRecord,
  withParticipation,
  withWorkload,
} from '../../../support/application'
import { d } from '../../../support/values'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })

/** 계산 엔진이 대안을 선택한 유일한 업무의 배분 기준 값이 0일 때 기록하는 규칙이다. */
const TOKEN_RULE = SOLE_WORKLOAD_ALLOCATION.token_share
const SEAT_RULE = SOLE_WORKLOAD_ALLOCATION.user_share
/** 계산 엔진이 대안을 선택한 업무가 여럿이고 배분 기준 값의 합계가 0일 때 기록하는 규칙이다. */
const EQUAL_TOKEN_RULE = EQUAL_WORKLOAD_ALLOCATION.token_share
const EQUAL_SEAT_RULE = EQUAL_WORKLOAD_ALLOCATION.user_share

function dependencies(release: ScopedRelease = releaseWithDiscounts()) {
  return { referenceData: new FakeReferenceDataRepository(release), hasher: new FakeHasher() }
}

async function viewOf(
  experiments: ExperimentSettingsInput | undefined,
  scenario: ScenarioInput = syntheticScenario(),
): Promise<ExperimentsViewDto> {
  const input = experiments === undefined ? scenario : { ...scenario, experiments }
  const result = await new RunOptimizationExperiments(dependencies()).execute(input)
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

function experimentOf(view: ExperimentsViewDto, kind: ExperimentKind): ExperimentResultDto {
  const experiment = view.experiments.find((item) => item.kind === kind)
  if (experiment === undefined) throw new Error(`실험 결과가 없다: ${kind}`)
  return experiment
}

/** 업무별 행의 금액만 모은다. 금액의 근거는 근거 테스트에서 따로 확인한다. */
function amountsOf(workloads: ExperimentsViewDto['workloads']) {
  return workloads.map(({ workloadId, base, experiments, combined }) => ({
    workloadId,
    base,
    experiments: experiments.map(({ kind, cumulative, difference }) => ({
      kind,
      cumulative,
      difference,
    })),
    ...(combined === undefined
      ? {}
      : { combined: { cumulative: combined.cumulative, difference: combined.difference } }),
  }))
}

/** 업무 금액 근거 항목의 대안, 나눈 요청 여부, 금액, 산식 ID다. */
function periodsOf(periods: readonly ExperimentWorkloadPeriodDto[]) {
  return periods.map(({ periodId, optionId, routed, cost, evidence }) => ({
    periodId,
    optionId,
    routed,
    cost,
    formulas: evidence.map(({ formulaId }) => formulaId),
  }))
}

function workloadOf(view: ExperimentsViewDto, workloadId: string) {
  const workload = view.workloads.find((item) => item.workloadId === workloadId)
  if (workload === undefined) throw new Error(`업무 행이 없다: ${workloadId}`)
  return workload
}

// 합성 기준정보의 선택 조합: chat은 api-basic, analysis는 gpu-rental, agent는 api-flagship이다.
// 기간별 합계는 1년차 $14,760, 2년차 $20,760이고 누적 $35,520이다.
// 업무별 누적 금액은 chat $10,800, analysis $17,520, agent $7,200이다.
const CACHE_CHAT: ExperimentSettingsInput = {
  promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '0.1' },
}
const BATCH_AGENT: ExperimentSettingsInput = {
  batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
}

describe('RunOptimizationExperiments', () => {
  it('실험 6종을 정해진 순서로 반환하고, 켠 실험이 없으면 기준 시나리오의 합계만 계산한다', async () => {
    // Act
    const view = await viewOf(undefined)

    // Assert
    expect(view.experiments.map(({ kind, status }) => [kind, status])).toEqual([
      ['model_routing', 'disabled'],
      ['context_reduction', 'disabled'],
      ['prompt_caching', 'disabled'],
      ['batch_processing', 'disabled'],
      ['commitment', 'disabled'],
      ['gpu_operations', 'disabled'],
    ])
    expect(view.base.periods.map(({ periodId, total }) => ({ periodId, total }))).toEqual([
      { periodId: 'Y1', total: usd('14760') },
      { periodId: 'Y2', total: usd('20760') },
    ])
    expect(view.base.cumulative).toEqual(usd('35520'))
    expect(view.combined).toBeUndefined()
    expect(amountsOf(view.workloads)).toEqual([
      { workloadId: 'chat', base: usd('10800'), experiments: [] },
      { workloadId: 'analysis', base: usd('17520'), experiments: [] },
      { workloadId: 'agent', base: usd('7200'), experiments: [] },
    ])
  })

  it('실험마다 기준 시나리오의 복사본에 적용해 다시 계산하고 기준 대비 차이를 계산한다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    // 캐시: chat 월 입력 비용 $100 → $57.5, 월 $257.5 → 누적 $9,270
    expect(experimentOf(view, 'prompt_caching').outcome).toMatchObject({
      periods: [
        { periodId: 'Y1', total: usd('14250') },
        { periodId: 'Y2', total: usd('19740') },
      ],
      cumulative: usd('33990'),
      difference: usd('-1530'),
    })
    // 배치: agent 월 $200 × (1 − 0.5 × 0.5) = $150 → 누적 $5,400
    expect(experimentOf(view, 'batch_processing').outcome).toMatchObject({
      cumulative: usd('33720'),
      difference: usd('-1800'),
      changeRate: { status: 'calculated', value: '-0.050675675676' },
    })
  })

  it('켠 실험을 모두 한 복사본에 적용한 결합 결과를 계산하고, 대상 업무가 겹치지 않으면 중복 효과가 0이다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    expect(view.combined).toMatchObject({
      kinds: ['prompt_caching', 'batch_processing'],
      cumulative: usd('32190'),
      difference: usd('-3330'),
      sumOfIndividual: usd('-3330'),
      overlap: usd('0'),
    })
  })

  it('같은 업무에 적용한 실험의 절감액을 더하지 않고 결합 결과로 다시 계산하며, 차이를 실험 간 중복 효과로 표시한다', async () => {
    // Act
    const view = await viewOf({
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0.1' },
      ...BATCH_AGENT,
    })

    // Assert
    // 캐시: agent 월 $157.5 → 절감 $1,530, 배치: 절감 $1,800, 결합: 월 $118.125 → 절감 $2,947.5
    expect(experimentOf(view, 'prompt_caching').outcome?.difference).toEqual(usd('-1530'))
    expect(view.combined).toMatchObject({
      cumulative: usd('32572.5'),
      difference: usd('-2947.5'),
      sumOfIndividual: usd('-3330'),
      overlap: usd('382.5'),
    })
  })

  it('업무별로 기준 누적 금액, 실험별 금액, 결합 금액과 차이를 계산한다', async () => {
    // Act
    const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

    // Assert
    expect(amountsOf(view.workloads)).toEqual([
      {
        workloadId: 'chat',
        base: usd('10800'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('9270'), difference: usd('-1530') },
          { kind: 'batch_processing', cumulative: usd('10800'), difference: usd('0') },
        ],
        combined: { cumulative: usd('9270'), difference: usd('-1530') },
      },
      {
        workloadId: 'analysis',
        base: usd('17520'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('17520'), difference: usd('0') },
          { kind: 'batch_processing', cumulative: usd('17520'), difference: usd('0') },
        ],
        combined: { cumulative: usd('17520'), difference: usd('0') },
      },
      {
        workloadId: 'agent',
        base: usd('7200'),
        experiments: [
          { kind: 'prompt_caching', cumulative: usd('7200'), difference: usd('0') },
          { kind: 'batch_processing', cumulative: usd('5400'), difference: usd('-1800') },
        ],
        combined: { cumulative: usd('5400'), difference: usd('-1800') },
      },
    ])
  })

  it('모델 구성 실험은 나눈 요청의 금액을 원래 업무에 합산하고, 적용하지 않은 업무와 품질 영향을 표시한다', async () => {
    // Act
    const view = await viewOf({
      modelRouting: {
        enabled: true,
        workloadIds: ['chat', 'analysis', 'agent'],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
    })

    // Assert
    // agent 월 $200 중 30%는 $60, 나머지 70%는 api-balanced로 $14 → 월 $74, 누적 $2,664
    const routing = experimentOf(view, 'model_routing')
    expect(routing.outcome).toMatchObject({ cumulative: usd('30984'), difference: usd('-4536') })
    expect(routing.outcome?.scopes).toEqual([
      {
        kind: 'model_routing',
        applied: [{ workloadId: 'agent', routed: false }],
        skipped: [
          { workloadId: 'chat', routed: false, reason: 'NOT_LOWER_TIER', violations: [] },
          { workloadId: 'analysis', routed: false, reason: 'NOT_LOWER_TIER', violations: [] },
        ],
        impacts: [
          {
            code: 'QUALITY_TIER_BELOW_REQUIRED',
            workloadId: 'agent',
            share: '0.7',
            required: 'flagship',
            offered: 'balanced',
          },
        ],
      },
    ])
    expect(workloadOf(view, 'agent').combined).toMatchObject({
      cumulative: usd('2664'),
      difference: usd('-4536'),
    })
  })

  describe('상위 모델 비중이 0인 모델 구성 실험', () => {
    // gpu-rental에 월 $1,000의 인력비를 추가한다. 요청을 모두 나누면 원래 업무의 토큰이 0이 되므로, 계산 엔진은
    // 고정비를 토큰 비중으로 나누지 않는다. 원래 대안을 선택한 업무가 하나이면, 고정비 전체를 원래 업무에 배분하고
    // (단독 업무 규칙), 여럿이면 업무 수로 똑같이 나눈다(균등 배분 규칙).
    const release = (): ScopedRelease => {
      const base = syntheticRelease()
      return {
        ...base,
        options: base.options.map((option) =>
          option.id === 'gpu-rental'
            ? {
                ...option,
                recurringCosts: [
                  {
                    component: 'personnel' as const,
                    basis: 'per_month' as const,
                    amount: d('1000'),
                    sourceRef: 'Ops!P2',
                  },
                ],
              }
            : option,
        ),
      }
    }
    const routeAll = (workloadIds: readonly string[]): ExperimentSettingsInput => ({
      modelRouting: { enabled: true, workloadIds, topShare: '0', routedOptionId: 'api-basic' },
    })
    const run = async (scenario: ScenarioInput) => {
      const result = await new RunOptimizationExperiments(dependencies(release())).execute(scenario)
      if (!result.ok) throw new Error(JSON.stringify(result.error))
      return result.value
    }

    it('원래 대안을 선택한 유일한 업무이면 원래 대안의 고정비를 원래 업무의 금액에 합산한다', async () => {
      // Act
      const view = await run({ ...syntheticScenario(), experiments: routeAll(['analysis']) })

      // Assert
      // analysis의 요청은 모두 api-basic으로 처리한다. 1년차 월 $60 × 12, 2년차 월 $120 × 12로 $2,160이고,
      // GPU를 쓰지 않아도 gpu-rental의 인력비 $1,000 × 24개월 = $24,000이 남는다.
      const analysis = view.workloads.find(({ workloadId }) => workloadId === 'analysis')
      expect(analysis?.base).toEqual(usd('41520'))
      expect(analysis?.experiments).toMatchObject([
        { kind: 'model_routing', cumulative: usd('26160'), difference: usd('-15360') },
      ])
      expect(experimentOf(view, 'model_routing').outcome?.difference).toEqual(usd('-15360'))
    })

    it('토큰이 없는 원래 요청에 대안 비용 전체를 배분하면 기간 금액을 대안 비용으로 표시하고, 배분 근거의 산식과 배분 기준에 그 규칙을 기록한다', async () => {
      // Act
      const view = await run({ ...syntheticScenario(), experiments: routeAll(['analysis']) })

      // Assert
      // 원래 요청(gpu-rental)은 GPU가 필요 없으므로 기간 금액은 인력비 $1,000 × 12개월 = $12,000이다.
      const analysis = view.workloads.find(({ workloadId }) => workloadId === 'analysis')
      const original = (analysis?.experiments[0]?.periods ?? []).filter(({ routed }) => !routed)
      expect(original.map(({ periodId, cost }) => [periodId, cost])).toEqual([
        ['Y1', usd('12000')],
        ['Y2', usd('12000')],
      ])
      const basisOf = (period: ExperimentWorkloadPeriodDto | undefined, formula: string) =>
        period?.evidence.find(({ formulaId }) => formulaId === formula)?.assumptions
      // 토큰 비중 배분의 산식으로는 0 ÷ 0이 되므로, 대안 비용 전체를 사용한 규칙의 산식 ID로 기록한다.
      expect(basisOf(original[0], TOKEN_RULE.formulaId)).toEqual([
        { code: 'ALLOCATION_BASIS', value: TOKEN_RULE.basis },
      ])
      expect(basisOf(original[0], 'shared.token_share_allocation')).toBeUndefined()
      // 기준 시나리오는 토큰 비중으로 배분하므로 산식과 배분 기준을 바꾸지 않는다.
      expect(basisOf(analysis?.basePeriods[0], 'shared.token_share_allocation')).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'token_share' },
      ])
      // 배분 근거가 아닌 근거의 가정(예를 들어 GPU 수 근거의 처리량 출처)은 바꾸지 않는다.
      const otherAssumptionsOf = (period: ExperimentWorkloadPeriodDto | undefined) =>
        period?.evidence
          .filter(({ formulaId }) => formulaId !== TOKEN_RULE.formulaId)
          .map(({ formulaId, assumptions }) => [formulaId, assumptions])
      const others = otherAssumptionsOf(original[0])
      expect(others).toContainEqual([
        'capacity.gpu_count',
        expect.arrayContaining([{ code: 'THROUGHPUT_SOURCE', value: 'estimated' }]),
      ])
      expect(JSON.stringify(others)).not.toContain(TOKEN_RULE.basis)
    })

    it('기준 시나리오에서 토큰이 없는 업무가 고정비가 있는 대안을 단독으로 선택하면, 기준 열에도 대안 비용 전체를 업무 금액으로 표시한다', async () => {
      // Arrange: analysis의 참여율이 0이면 기준 시나리오에서도 토큰이 0이므로, 계산 엔진은 gpu-rental의 비용 전체를
      // analysis에 배분한다.
      const none = { Y1: '0', Y2: '0' }
      const scenario = withParticipation(syntheticScenario(), { analysis: none })

      // Act
      const view = await run({ ...scenario, experiments: routeAll(['analysis']) })

      // Assert
      // gpu-rental은 GPU를 쓰지 않아도 인력비 $1,000 × 24개월 = $24,000이 남으므로, 기준 열과 실험 열이 같은 금액이다.
      const analysis = view.workloads.find(({ workloadId }) => workloadId === 'analysis')
      expect(analysis?.base).toEqual(usd('24000'))
      expect(analysis?.experiments).toMatchObject([
        { kind: 'model_routing', cumulative: usd('24000'), difference: usd('0') },
      ])
    })

    it('원래 대안을 선택한 업무가 모두 요청을 나누면 원래 대안의 고정비를 업무 수로 똑같이 나눠, 업무별 차이의 합이 전체 차이와 같다', async () => {
      // Arrange: chat도 gpu-rental을 선택한다.
      const scenario = {
        ...syntheticScenario(),
        selection: { ...syntheticScenario().selection, chat: 'gpu-rental' },
        experiments: routeAll(['chat', 'analysis']),
      }

      // Act
      const view = await run(scenario)

      // Assert: 원래 요청(gpu-rental)의 기간 금액은 인력비 $1,000 × 12개월 = $12,000을 두 업무가 나눈 $6,000이다.
      for (const workloadId of ['chat', 'analysis']) {
        const row = view.workloads.find((item) => item.workloadId === workloadId)
        const original = (row?.experiments[0]?.periods ?? []).filter(({ routed }) => !routed)
        expect(original.map(({ periodId, cost }) => [periodId, cost])).toEqual([
          ['Y1', usd('6000')],
          ['Y2', usd('6000')],
        ])
        const allocation = original[0]?.evidence.find(
          ({ formulaId }) => formulaId === EQUAL_TOKEN_RULE.formulaId,
        )
        expect(allocation?.assumptions).toEqual([
          { code: 'ALLOCATION_BASIS', value: EQUAL_TOKEN_RULE.basis },
        ])
        expect(row?.experiments[0]?.difference.status).toBe('calculated')
      }
      const amounts = view.workloads.map(({ experiments }) => {
        const difference = experiments[0]?.difference
        return difference?.status === 'calculated' ? difference.value.amount : undefined
      })
      expect(amounts).not.toContain(undefined)
      const sum = amounts.reduce((total, amount) => total.plus(d(amount ?? '0')), d('0'))
      const outcome = experimentOf(view, 'model_routing').outcome?.difference
      expect(outcome?.status).toBe('calculated')
      expect(usd(sum.toString())).toEqual(outcome)
    })
  })

  describe('좌석형 대안의 배분 근거', () => {
    /** 월 $100의 소프트웨어 비용이 있는 좌석형 대안이다. 12개월 금액은 $1,200이다. */
    const SEAT_WITH_FEE: SeatOptionTemplate = {
      ...SEAT_OPTION,
      recurringCosts: [
        { component: 'software', basis: 'per_month', amount: d('100'), sourceRef: 'Seat!R1' },
      ],
    }
    /** draft만 좌석형 대안을 선택하고 draft의 사용자 수를 users명으로 입력한 기준 시나리오의 1년차 금액이다. */
    const basePeriodOf = async (seat: SeatOptionTemplate, users = '0') => {
      const base = taskScenario()
      const scenario = taskScenario({
        selection: { ...base.selection, draft: 'seat-team' },
        workloads: base.workloads.map((workload) =>
          workload.workloadId === 'draft' ? { ...workload, users: { annual: users } } : workload,
        ),
      })
      const result = await new RunOptimizationExperiments(
        dependencies(releaseWithSeatOption(taskSetRelease(), seat)),
      ).execute(scenario)
      if (!result.ok) throw new Error(JSON.stringify(result.error))
      return result.value.workloads.find(({ workloadId }) => workloadId === 'draft')?.basePeriods[0]
    }
    const allocationOf = (period: ExperimentWorkloadPeriodDto | undefined, formula: string) =>
      period?.evidence.find(({ formulaId }) => formulaId === formula)
    const basisOf = (period: ExperimentWorkloadPeriodDto | undefined, formula: string) =>
      allocationOf(period, formula)?.assumptions.filter(({ code }) => code === 'ALLOCATION_BASIS')

    // draft만 좌석형 대안을 선택하고 사용자 수를 0명으로 입력하면, 사용자 수 합계가 0명이므로 좌석형 대안의 비용을
    // 사용자 수 비중으로 배분할 수 없다. 따라서 대안 비용 전체를 draft의 금액으로 사용하고, 배분 근거의 산식과 배분
    // 기준에 사용자가 없는 업무의 규칙을 기록한다.
    it('사용자가 없는 업무가 단독으로 선택하고 반복 비용이 없으면 금액은 $0이고, 배분 근거에 사용자가 없는 업무의 규칙을 기록한다', async () => {
      // Act
      const period = await basePeriodOf(SEAT_OPTION)

      // Assert: 최소 좌석 수(5석)는 사용자가 있을 때만 적용하므로 좌석 비용은 $0이다.
      expect(period?.cost).toEqual(usd('0'))
      const formulas = period?.evidence.map(({ formulaId }) => formulaId)
      expect(formulas).toContain(SEAT_RULE.formulaId)
      // 사용자 수 비중 산식(0 ÷ 0)과 토큰이 없는 업무의 규칙은 기록하지 않는다.
      expect(formulas).not.toContain('shared.user_share_allocation')
      expect(formulas).not.toContain(TOKEN_RULE.formulaId)
      expect(basisOf(period, SEAT_RULE.formulaId)).toEqual([
        { code: 'ALLOCATION_BASIS', value: SEAT_RULE.basis },
      ])
    })

    it('사용자가 없는 업무가 단독으로 선택하고 반복 비용이 있으면 반복 비용 전체를 금액으로 사용하므로, 배분 근거의 배분 전 총액과 금액이 같다', async () => {
      // Act
      const period = await basePeriodOf(SEAT_WITH_FEE)

      // Assert
      expect(period?.cost).toEqual(usd('1200'))
      const allocation = allocationOf(period, SEAT_RULE.formulaId)
      expect(allocation?.inputs.find(({ name }) => name === 'total')?.value).toBe('1200')
      expect(basisOf(period, SEAT_RULE.formulaId)).toEqual([
        { code: 'ALLOCATION_BASIS', value: SEAT_RULE.basis },
      ])
    })

    it('사용자가 있는 업무가 단독으로 선택하면 사용자 수 비중 배분의 산식과 배분 기준을 유지한다', async () => {
      // Act: 사용자 3명이어도 최소 5석을 구독하므로, 좌석 비용은 5석 × $25 × 12개월 = $1,500이다.
      const period = await basePeriodOf(SEAT_WITH_FEE, '3')

      // Assert
      expect(period?.cost).toEqual(usd('2700'))
      expect(period?.evidence.map(({ formulaId }) => formulaId)).not.toContain(SEAT_RULE.formulaId)
      expect(basisOf(period, 'shared.user_share_allocation')).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'user_share' },
      ])
    })

    it('사용자가 없는 업무 여럿이 함께 선택하면 좌석형 대안의 비용을 업무 수로 똑같이 나누고, 배분 근거에 사용자가 없는 업무의 균등 배분 규칙을 기록한다', async () => {
      // Arrange: chat과 analysis가 좌석형 대안을 선택하고, 두 업무의 참여율이 0%이므로, 사용자 수가 0명이다.
      const scenario = withParticipation(
        syntheticScenario({
          selection: { chat: 'seat-team', analysis: 'seat-team', agent: 'api-flagship' },
        }),
        { chat: { Y1: '0', Y2: '0' }, analysis: { Y1: '0', Y2: '0' } },
      )

      // Act
      const result = await new RunOptimizationExperiments(
        dependencies(releaseWithSeatOption(syntheticRelease(), SEAT_WITH_FEE)),
      ).execute(scenario)

      // Assert: 반복 비용 $1,200을 두 업무가 $600씩 부담한다.
      if (!result.ok) throw new Error(JSON.stringify(result.error))
      for (const workloadId of ['chat', 'analysis']) {
        const row = result.value.workloads.find((item) => item.workloadId === workloadId)
        const period = row?.basePeriods[0]
        expect(period?.cost).toEqual(usd('600'))
        expect(basisOf(period, EQUAL_SEAT_RULE.formulaId)).toEqual([
          { code: 'ALLOCATION_BASIS', value: EQUAL_SEAT_RULE.basis },
        ])
        expect(period?.evidence.map(({ formulaId }) => formulaId)).not.toContain(
          'shared.user_share_allocation',
        )
      }
    })
  })

  it('모델 구성 실험을 계산할 수 있으면 나눈 요청에만 캐시 사용을 적용할 수 있는 업무를 표시한다', async () => {
    // Arrange: analysis는 캐시 단가가 없는 api-balanced를 선택하고, 요청의 70%를 캐시 단가가 있는 api-basic으로
    // 나눈다.
    const scenario = {
      ...syntheticScenario(),
      selection: { ...syntheticScenario().selection, analysis: 'api-balanced' },
    }
    const routing: ExperimentSettingsInput = {
      modelRouting: {
        enabled: true,
        workloadIds: ['analysis'],
        topShare: '0.3',
        routedOptionId: 'api-basic',
      },
    }

    // Act
    const [routed, direct] = await Promise.all([
      viewOf(routing, scenario),
      viewOf(undefined, scenario),
    ])

    // Assert
    const analysisOf = (view: ExperimentsViewDto) =>
      experimentOf(view, 'prompt_caching').applicability.find(
        ({ workloadId }) => workloadId === 'analysis',
      )
    expect(analysisOf(routed)).toEqual({
      workloadId: 'analysis',
      skip: { reason: 'NO_CACHE_PRICING', violations: [] },
      routedOnly: true,
    })
    expect(analysisOf(direct)).toEqual({
      workloadId: 'analysis',
      skip: { reason: 'NO_CACHE_PRICING', violations: [] },
    })
  })

  it('결합 결과에서는 모델 구성 실험으로 나눈 요청에도 다음 실험을 적용하고, 나눈 요청을 표시한다', async () => {
    // Act
    const view = await viewOf({
      modelRouting: {
        enabled: true,
        workloadIds: ['agent'],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
      promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
    })

    // Assert
    const caching = view.combined?.scopes.find(({ kind }) => kind === 'prompt_caching')
    expect(caching).toEqual({
      kind: 'prompt_caching',
      applied: [{ workloadId: 'agent', routed: false }],
      skipped: [{ workloadId: 'agent', routed: true, reason: 'NO_CACHE_PRICING', violations: [] }],
      impacts: [],
    })
  })

  it('약정 조건 실험은 새 단가 조건의 기준정보 단가로 다시 계산하고 약정 기간을 영향으로 표시한다', async () => {
    // Act
    const view = await viewOf(
      { commitment: { enabled: true, pricingCondition: 'reserved_1_year' } },
      syntheticScenario({ pricingCondition: 'on_demand' }),
    )

    // Assert
    // 온디맨드 $2/시간 → 1년 예약 $1/시간, GPU 1개 × 730시간 × 12개월 × 2년
    expect(view.base.cumulative).toEqual(usd('53040'))
    expect(experimentOf(view, 'commitment').outcome).toMatchObject({
      cumulative: usd('35520'),
      difference: usd('-17520'),
      scopes: [
        {
          kind: 'commitment',
          applied: [{ workloadId: 'analysis', routed: false }],
          skipped: [
            { workloadId: 'chat', routed: false, reason: 'API_OPTION', violations: [] },
            { workloadId: 'agent', routed: false, reason: 'API_OPTION', violations: [] },
          ],
          impacts: [{ code: 'COMMITMENT_MONTHS', optionId: 'gpu-rental', months: '12' }],
        },
      ],
    })
  })

  it('GPU 운영 조건 실험은 기준정보 가동률에 대한 비율로 처리량을 바꾸고 가동률 영향을 표시한다', async () => {
    // Arrange
    // GPU당 월 처리량 30M: 2년차 analysis 월 100M 토큰은 GPU 4개, 가동률 90%(처리량 36M)이면 3개다.
    const scenario = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '30000000', source: 'estimated' },
    })

    // Act
    const view = await viewOf(
      { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
      scenario,
    )

    // Assert
    expect(view.gpuBase).toEqual({
      utilization: { value: '0.75', sourceRef: 'Sheet!U1' },
      headroomFactor: { value: '1', sourceRef: 'Sheet!H1' },
    })
    expect(experimentOf(view, 'gpu_operations').outcome).toMatchObject({
      difference: usd('-8760'),
      scopes: [
        {
          kind: 'gpu_operations',
          applied: [{ workloadId: 'analysis', routed: false }],
          impacts: [{ code: 'UTILIZATION_INCREASED', from: '0.75', to: '0.9' }],
        },
      ],
    })
  })

  it('GPU 운영 조건 실험의 GPU 수 근거는 환산한 처리량을 계산값으로 두고, 환산 전 처리량과 두 가동률을 출처와 함께 기록한다', async () => {
    // Act: 기준정보 처리량 1,000,000,000(Sheet!T1, 가동률 75%)을 목표 가동률 90%로 환산하면 1,200,000,000이다.
    const view = await viewOf({
      gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' },
    })

    // Assert
    const analysis = view.workloads.find(({ workloadId }) => workloadId === 'analysis')
    const sizingOf = (periods: readonly ExperimentWorkloadPeriodDto[] | undefined) =>
      periods
        ?.flatMap(({ evidence }) => evidence)
        .find(({ formulaId }) => formulaId === 'capacity.gpu_count')
        ?.inputs.map(({ name, value, sourceRef }) => [name, value, sourceRef])
    const experiment = sizingOf(
      analysis?.experiments.find(({ kind }) => kind === 'gpu_operations')?.periods,
    )
    expect(experiment).toContainEqual(['headroomFactor', '1', 'Sheet!H1'])
    expect(experiment).toContainEqual(['throughputPerGpu', '1200000000', undefined])
    expect(experiment).toContainEqual(['baseThroughputPerGpu', '1000000000', 'Sheet!T1'])
    expect(experiment).toContainEqual(['baseUtilization', '0.75', 'Sheet!U1'])
    expect(experiment).toContainEqual(['targetUtilization', '0.9', USER_INPUT_SOURCE])
    // 기준 시나리오는 워크북 처리량을 그대로 사용하므로 원본 위치를 유지하고 환산 과정이 없다.
    const base = sizingOf(analysis?.basePeriods)
    expect(base).toContainEqual(['throughputPerGpu', '1000000000', 'Sheet!T1'])
    expect(base).toContainEqual(['headroomFactor', '1', 'Sheet!H1'])
    expect(base).toContainEqual(['gpusPerUnit', '1', 'Gpu!U1'])
    expect(base?.map(([name]) => name)).not.toContain('baseUtilization')
  })

  it('처리량 곡선과 응답 속도 목표가 있는 업무의 GPU 운영 조건 근거는 그 업무에 적용한 곡선 처리량의 환산 전 값을 기록한다', async () => {
    // Arrange: 곡선은 응답 속도 10에서 1.0B, 60에서 0.2B이고, analysis의 목표는 사용자당 초당 50토큰이다.
    // 목표 50의 환산 전 처리량은 1.0B − 0.8B × 40 ÷ 50 = 0.36B이고, 가동률 90%로 환산하면 0.432B다.
    const scenario = withWorkload(
      syntheticScenario({ throughput: measuredCurve('60') }),
      'analysis',
      {
        responseTarget: RESPONSE_TARGET_50,
      },
    )

    // Act
    const view = await viewOf(
      { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
      scenario,
    )

    // Assert
    const inputs = workloadOf(view, 'analysis')
      .experiments.find(({ kind }) => kind === 'gpu_operations')
      ?.periods.flatMap(({ evidence }) => evidence)
      .find(({ formulaId }) => formulaId === 'capacity.gpu_count_by_response_speed')
      ?.inputs.map(({ name, value, sourceRef }) => [name, value, sourceRef])
    expect(inputs).toContainEqual(['throughputPerGpu:analysis', '432000000', undefined])
    expect(inputs).toContainEqual(['baseThroughputPerGpu:analysis', '360000000', 'bench.csv'])
    expect(inputs).toContainEqual(['baseUtilization', '0.75', 'Sheet!U1'])
    expect(inputs).toContainEqual(['targetUtilization', '0.9', USER_INPUT_SOURCE])
    expect(inputs?.map(([name]) => name)).not.toContain('baseThroughputPerGpu')
  })

  it('여유율을 바꾼 GPU 운영 조건 실험의 GPU 수 근거는 여유율을 사용자 입력으로 기록하고, 기준정보와 같은 값이면 원본 위치를 기록한다', async () => {
    // Arrange
    const headroomOf = async (headroomFactor: string) => {
      const view = await viewOf({
        gpuOperations: { enabled: true, utilization: '', headroomFactor },
      })
      const analysis = view.workloads.find(({ workloadId }) => workloadId === 'analysis')
      return analysis?.experiments
        .find(({ kind }) => kind === 'gpu_operations')
        ?.periods.flatMap(({ evidence }) => evidence)
        .find(({ formulaId }) => formulaId === 'capacity.gpu_count')
        ?.inputs.find(({ name }) => name === 'headroomFactor')
    }

    // Act & Assert: 기준정보의 여유율은 1배(Sheet!H1)다.
    expect(await headroomOf('1.5')).toMatchObject({ value: '1.5', sourceRef: USER_INPUT_SOURCE })
    expect(await headroomOf('1')).toMatchObject({ value: '1', sourceRef: 'Sheet!H1' })
  })

  it('여유율을 기준정보보다 낮추면 선택한 GPU 대안별로 여유율 영향을 표시한다', async () => {
    // Arrange
    const release = releaseWithDiscounts(
      syntheticRelease({
        gpuSizing: {
          ...syntheticRelease().gpuSizing,
          headroomFactor: { value: d('1.2'), sourceRef: 'Sheet!H1' },
        },
      }),
    )

    // Act
    const result = await new RunOptimizationExperiments(dependencies(release)).execute({
      ...syntheticScenario(),
      experiments: { gpuOperations: { enabled: true, utilization: '', headroomFactor: '1' } },
    })

    // Assert
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    expect(result.value.gpuBase.headroomFactor).toEqual({ value: '1.2', sourceRef: 'Sheet!H1' })
    expect(experimentOf(result.value, 'gpu_operations').outcome?.scopes[0]?.impacts).toEqual([
      { code: 'HEADROOM_REDUCED', optionId: 'gpu-rental', from: '1.2', to: '1' },
    ])
  })

  it('응답 속도 목표가 있는 업무를 응답 속도 자료가 없는 하위 대안으로 나누면 응답 속도 영향을 표시한다', async () => {
    // Arrange
    const scenario = withWorkload(syntheticScenario(), 'agent', {
      responseTarget: RESPONSE_TARGET_50,
    })

    // Act
    const view = await viewOf(
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      },
      scenario,
    )

    // Assert
    expect(experimentOf(view, 'model_routing').outcome?.scopes[0]?.impacts).toEqual([
      {
        code: 'QUALITY_TIER_BELOW_REQUIRED',
        workloadId: 'agent',
        share: '0.7',
        required: 'flagship',
        offered: 'balanced',
      },
      { code: 'RESPONSE_SPEED_UNCONFIRMED', workloadId: 'agent' },
    ])
  })

  it('실험 설정 전에도 업무별 적용 가능 여부와 사유를 표시한다', async () => {
    // Act
    const view = await viewOf(undefined)

    // Assert
    expect(experimentOf(view, 'prompt_caching').applicability).toEqual([
      { workloadId: 'chat' },
      { workloadId: 'analysis', skip: { reason: 'GPU_OPTION', violations: [] } },
      { workloadId: 'agent' },
    ])
    expect(experimentOf(view, 'batch_processing').applicability).toEqual([
      { workloadId: 'chat', skip: { reason: 'INTERACTIVE_WORKLOAD', violations: [] } },
      { workloadId: 'analysis', skip: { reason: 'INTERACTIVE_WORKLOAD', violations: [] } },
      { workloadId: 'agent' },
    ])
  })

  it('입력이 필요하거나 잘못된 실험은 계산하지 않고, 계산할 수 있는 실험은 계속 계산한다', async () => {
    // Act
    const view = await viewOf({
      ...CACHE_CHAT,
      contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' },
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '2' },
    })

    // Assert
    expect(experimentOf(view, 'context_reduction')).toMatchObject({
      status: 'needs_input',
      missing: ['experiments.contextReduction.reduction'],
    })
    expect(experimentOf(view, 'context_reduction').outcome).toBeUndefined()
    expect(experimentOf(view, 'batch_processing')).toMatchObject({
      status: 'invalid',
      issues: [{ path: 'experiments.batchProcessing.share', code: 'OUT_OF_RANGE' }],
    })
    expect(view.combined).toMatchObject({ kinds: ['prompt_caching'], overlap: usd('0') })
  })

  it('켠 실험이 없으면 다른 화면과 같은 실행 ID를 사용하고, 계산한 실험은 실행 ID에 반영한다', async () => {
    // Arrange
    const mix = await new BuildDeploymentMix(dependencies()).execute(syntheticScenario())
    if (!mix.ok) throw new Error('조합 계산 실패')

    // Act
    const [plain, pending, calculated, same] = await Promise.all([
      viewOf(undefined),
      viewOf({ contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } }),
      viewOf(CACHE_CHAT),
      viewOf({
        promptCaching: {
          enabled: true,
          workloadIds: ['chat'],
          readShare: '0.50',
          writeShare: '0.10',
        },
      }),
    ])

    // Assert
    expect(plain.record.runId).toBe(mix.value.record.runId)
    expect(pending.record.runId).toBe(mix.value.record.runId)
    expect(calculated.record.runId).not.toBe(mix.value.record.runId)
    expect(same.record.runId).toBe(calculated.record.runId)
  })

  it('실험 설정은 다른 화면의 실행 ID에 영향을 주지 않는다', async () => {
    // Act
    const [plain, withExperiments] = await Promise.all([
      new BuildDeploymentMix(dependencies()).execute(syntheticScenario()),
      new BuildDeploymentMix(dependencies()).execute({
        ...syntheticScenario(),
        experiments: CACHE_CHAT,
      }),
    ])

    // Assert
    if (!plain.ok || !withExperiments.ok) throw new Error('조합 계산 실패')
    expect(withExperiments.value.record.runId).toBe(plain.value.record.runId)
  })

  describe('금액의 근거', () => {
    it('기준 시나리오 합계는 조합 화면의 선택 조합 합계와 같고, 대안별 기간 금액과 근거를 포함한다', async () => {
      // Act
      const [view, mix] = await Promise.all([
        viewOf({ ...CACHE_CHAT, ...BATCH_AGENT }),
        new BuildDeploymentMix(dependencies()).execute(syntheticScenario()),
      ])

      // Assert
      if (!mix.ok) throw new Error('조합 계산 실패')
      expect(view.base).toEqual(mix.value.selected)
    })

    it('실험 결과와 결합 결과의 합계는 실험을 적용한 복사본의 대안별 기간 금액과 근거, 누적 근거를 포함한다', async () => {
      // Act
      const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

      // Assert
      const caching = experimentOf(view, 'prompt_caching').outcome
      const chatCost = caching?.periods[0]?.options
        .find(({ optionId }) => optionId === 'api-basic')
        ?.directCosts.find(({ workloadId }) => workloadId === 'chat')
      // 캐시 사용 실험을 적용한 chat의 토큰 비용은 할인 산식으로 계산한다. 1년차 월 $257.5 × 12개월이다.
      expect(chatCost?.cost).toEqual(usd('3090'))
      expect(chatCost?.evidence.formulaId).toBe('api.token_cost_discounted')
      expect(
        caching?.periods.map(({ cumulativeEvidence }) => cumulativeEvidence.formulaId),
      ).toEqual(['tco.cumulative', 'tco.cumulative'])
      const combined = view.combined
      expect(combined?.periods.map(({ periodId, total }) => ({ periodId, total }))).toEqual([
        { periodId: 'Y1', total: usd('13650') },
        { periodId: 'Y2', total: usd('18540') },
      ])
      expect(combined?.options.map(({ optionId }) => optionId)).toEqual([
        'api-basic',
        'api-flagship',
        'gpu-rental',
      ])
    })

    it('업무별 행은 기준 시나리오, 실험별, 결합 결과마다 업무가 사용한 대안의 기간별 금액과 산식을 포함한다', async () => {
      // Act
      const view = await viewOf({ ...CACHE_CHAT, ...BATCH_AGENT })

      // Assert
      const chat = workloadOf(view, 'chat')
      expect(periodsOf(chat.basePeriods)).toEqual([
        {
          periodId: 'Y1',
          optionId: 'api-basic',
          routed: false,
          cost: usd('3600'),
          formulas: ['api.token_cost'],
        },
        {
          periodId: 'Y2',
          optionId: 'api-basic',
          routed: false,
          cost: usd('7200'),
          formulas: ['api.token_cost'],
        },
      ])
      const caching = chat.experiments.find(({ kind }) => kind === 'prompt_caching')
      expect(periodsOf(caching?.periods ?? [])).toEqual([
        {
          periodId: 'Y1',
          optionId: 'api-basic',
          routed: false,
          cost: usd('3090'),
          formulas: ['api.token_cost_discounted'],
        },
        {
          periodId: 'Y2',
          optionId: 'api-basic',
          routed: false,
          cost: usd('6180'),
          formulas: ['api.token_cost_discounted'],
        },
      ])
      expect(periodsOf(chat.combined?.periods ?? []).map(({ cost }) => cost)).toEqual([
        usd('3090'),
        usd('6180'),
      ])
      // GPU 대안을 선택한 업무는 GPU 수, 요소별 비용, 공유 비용 배분 순서의 근거를 가진다.
      const analysis = workloadOf(view, 'analysis')
      expect(periodsOf(analysis.basePeriods)[0]).toMatchObject({
        periodId: 'Y1',
        optionId: 'gpu-rental',
        routed: false,
      })
      expect(periodsOf(analysis.basePeriods)[0]?.formulas).toEqual([
        'capacity.gpu_count',
        'self_host.gpu_rent',
        'shared.token_share_allocation',
      ])
    })

    it('모델 구성 실험으로 나눈 요청은 원래 업무 행에 나눈 요청 표시와 함께 기간별 금액과 산식을 둔다', async () => {
      // Act
      const view = await viewOf({
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
      })

      // Assert
      // 1년차 agent 월 $200 중 30%는 api-flagship으로 월 $60, 나머지 70%는 api-balanced로 월 $14다. 2년차는 사용자가
      // 2배이므로 금액도 2배다.
      const routing = workloadOf(view, 'agent').experiments.find(
        ({ kind }) => kind === 'model_routing',
      )
      expect(periodsOf(routing?.periods ?? [])).toEqual([
        {
          periodId: 'Y1',
          optionId: 'api-flagship',
          routed: false,
          cost: usd('720'),
          formulas: ['api.token_cost'],
        },
        {
          periodId: 'Y1',
          optionId: 'api-balanced',
          routed: true,
          cost: usd('168'),
          formulas: ['api.token_cost'],
        },
        {
          periodId: 'Y2',
          optionId: 'api-flagship',
          routed: false,
          cost: usd('1440'),
          formulas: ['api.token_cost'],
        },
        {
          periodId: 'Y2',
          optionId: 'api-balanced',
          routed: true,
          cost: usd('336'),
          formulas: ['api.token_cost'],
        },
      ])
    })
  })

  it('결과 금액을 표시 통화로 환산한다', async () => {
    // Act
    const [source, krw] = await Promise.all([
      viewOf({ ...CACHE_CHAT, ...BATCH_AGENT }),
      viewOf({ ...CACHE_CHAT, ...BATCH_AGENT }, syntheticScenario({ displayCurrency: 'KRW' })),
    ])

    // Assert
    expect(withoutRecord(krw)).toEqual(convertedToKrw(withoutRecord(source)))
  })

  it('기준 시나리오 입력이 잘못되면 다른 화면과 같이 INVALID_SCENARIO로 거부한다', async () => {
    // Act
    const result = await new RunOptimizationExperiments(dependencies()).execute(
      syntheticScenario({ periods: [{ periodId: 'Y1', employees: '-1' }] }),
    )

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
  })
})
