import type { EvidenceDto } from '@/application/dtos/common'
import {
  SOLE_SEAT_WORKLOAD_ALLOCATION,
  SOLE_SEAT_WORKLOAD_ALLOCATION_FORMULA,
  SOLE_WORKLOAD_ALLOCATION,
  SOLE_WORKLOAD_ALLOCATION_FORMULA,
  type CombinedExperimentDto,
  type ExperimentImpactDto,
  type ExperimentOutcomeDto,
  type ExperimentResultDto,
  type ExperimentScopeDto,
  type ExperimentSkipDto,
  type ExperimentsViewDto,
  type ExperimentTotalsDto,
  type ExperimentWorkloadDto,
  type ExperimentWorkloadPeriodDto,
  type ExperimentWorkloadRefDto,
} from '@/application/dtos/experiments-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toRatioDto } from '@/application/mappers/domain-dto'
import { toMixTotalsDto, workloadOptionEvidence } from '@/application/mappers/mix-dto'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import type { SourcedValue } from '@/application/reference-data/reference-release'
import {
  assessExperiments,
  experimentsExtraInput,
  type ExperimentAssessment,
} from '@/application/scenario/experiment-settings'
import {
  evaluateMixInput,
  mixInputOf,
  type MixEvaluation,
} from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import {
  applyExperiments,
  experimentApplicability,
  type Experiment,
  type ExperimentApplication,
  type ExperimentImpact,
  type ExperimentKind,
  type ExperimentScope,
  type ModelRoutingExperiment,
  type SkipDetail,
} from '@/domain/services/experiment'
import type { MixInput, MixPeriodResult, MixResult, MixWorkloadCost } from '@/domain/services/mix'
import { ASSUMPTION_CODES, FORMULA_IDS } from '@/domain/services/formula-ids'
import { EXPERIMENT_IMPACT_CODES, REASON_CODES } from '@/domain/shared/reason-codes'
import { sumCosts, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'

/**
 * 최적화 실험 화면의 데이터를 만든다. 켠 실험을 하나씩 현재 선택 조합의 복사본에 적용해 다시 계산하고, 계산할 수 있는
 * 실험을 모두 한 복사본에 적용한 결합 결과를 계산한다. 결합 결과는 실험별 절감액을 더하지 않고 다시 계산하며, 두 값의
 * 차이를 실험 간 중복 효과로 반환한다. 실험 설정은 이 화면의 계산 실행 ID에만 반영한다.
 */
export class RunOptimizationExperiments {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(input: ScenarioInput): Promise<Result<ExperimentsViewDto>> {
    return runUseCase(async () => {
      const prepared = await prepareScenario(input, this.dependencies, {
        extraInput: (release) => experimentsExtraInput(assessExperiments(input, release)),
      })
      return buildExperimentsView(prepared, assessExperiments(input, prepared.release))
    })
  }
}

/** 실험을 적용한 복사본과 그 계산 결과다. */
interface Trial {
  readonly application: ExperimentApplication
  readonly evaluation: MixEvaluation
}

function buildExperimentsView(
  { model, record, display, release }: PreparedScenario,
  assessments: readonly ExperimentAssessment[],
): ExperimentsViewDto {
  const baseInput = mixInputOf(model, model.input.selection)
  const base = evaluateMixInput(baseInput)
  const ready = assessments.flatMap(({ experiment }) =>
    experiment === undefined ? [] : [experiment],
  )
  const trials = new Map<ExperimentKind, Trial>(
    ready.map((experiment) => [experiment.kind, trialOf(baseInput, [experiment])]),
  )
  const combined = ready.length === 0 ? undefined : trialOf(baseInput, ready)
  // 결합 결과는 모델 구성 실험으로 나눈 요청에도 다른 실험을 적용하므로, 적용 가능 여부도 나눈 요청을 함께 판단한다.
  const routing = ready.find(
    (experiment): experiment is ModelRoutingExperiment => experiment.kind === 'model_routing',
  )
  return deepFreeze({
    record,
    base: totalsOf(base, display),
    experiments: assessments.map((assessment) =>
      resultOf(assessment, baseInput, base, trials.get(assessment.kind), display, routing),
    ),
    ...(combined === undefined
      ? {}
      : { combined: combinedOf(combined, ready, [...trials.values()], base, display) }),
    workloads: model.workloads.map(({ id }) => workloadOf(id, base, trials, combined, display)),
    gpuBase: {
      utilization: sourcedDto(release.gpuSizing.utilization),
      headroomFactor: sourcedDto(release.gpuSizing.headroomFactor),
    },
  })
}

function trialOf(input: MixInput, experiments: readonly Experiment[]): Trial {
  const application = applyExperiments(input, experiments)
  return { application, evaluation: evaluateMixInput(application.input) }
}

function resultOf(
  assessment: ExperimentAssessment,
  baseInput: MixInput,
  base: MixEvaluation,
  trial: Trial | undefined,
  display: MoneyDisplay,
  routing: ModelRoutingExperiment | undefined,
): ExperimentResultDto {
  return {
    kind: assessment.kind,
    status: assessment.status,
    missing: assessment.missing,
    issues: assessment.issues,
    applicability: experimentApplicability(baseInput, assessment.target, routing).map(
      ({ workloadId, skip, routedOnly }) => ({
        workloadId,
        ...(skip === undefined ? {} : { skip: skipDto(skip) }),
        ...(routedOnly === undefined ? {} : { routedOnly }),
      }),
    ),
    ...(trial === undefined ? {} : { outcome: outcomeOf(trial, base, display) }),
  }
}

/** 기간별 합계와 누적 금액이다. 조합 화면과 같은 매퍼로 대안별 기간 금액과 근거를 함께 만든다. */
function totalsOf(evaluation: MixEvaluation, display: MoneyDisplay): ExperimentTotalsDto {
  return toMixTotalsDto(evaluation, display)
}

function outcomeOf(trial: Trial, base: MixEvaluation, display: MoneyDisplay): ExperimentOutcomeDto {
  const comparison = compareWithBaseline(trial.evaluation.cumulative, base.cumulative)
  const { origins, scopes } = trial.application
  return {
    ...totalsOf(trial.evaluation, display),
    difference: display.cost(comparison.difference),
    changeRate: toRatioDto(comparison.changeRate),
    scopes: scopes.map((scope) => scopeDto(scope, origins)),
  }
}

/**
 * 결합 결과다. 실험 간 중복 효과는 결합 차이 − 실험별 차이의 합이다. 어느 하나라도 산정하지 못했으면 중복 효과도
 * 미산정이다.
 */
function combinedOf(
  combined: Trial,
  experiments: readonly Experiment[],
  individual: readonly Trial[],
  base: MixEvaluation,
  display: MoneyDisplay,
): CombinedExperimentDto {
  const differenceOf = (trial: Trial) =>
    compareWithBaseline(trial.evaluation.cumulative, base.cumulative).difference
  const sumOfIndividual = sumCosts(individual.map(differenceOf))
  return {
    ...outcomeOf(combined, base, display),
    kinds: experiments.map(({ kind }) => kind),
    sumOfIndividual: display.cost(sumOfIndividual),
    overlap: display.cost(compareWithBaseline(differenceOf(combined), sumOfIndividual).difference),
  }
}

function workloadOf(
  workloadId: string,
  base: MixEvaluation,
  trials: ReadonlyMap<ExperimentKind, Trial>,
  combined: Trial | undefined,
  display: MoneyDisplay,
): ExperimentWorkloadDto {
  const baseCost = workloadTotal(base.result, [workloadId])
  const costOf = (trial: Trial) => {
    const routedIds = Object.entries(trial.application.origins)
      .filter(([, origin]) => origin === workloadId)
      .map(([routedId]) => routedId)
    const cumulative = workloadTotal(trial.evaluation.result, [workloadId, ...routedIds])
    return {
      cumulative: display.cost(cumulative),
      difference: display.cost(compareWithBaseline(cumulative, baseCost).difference),
      periods: workloadPeriods(trial.evaluation.result, workloadId, routedIds, display),
    }
  }
  return {
    workloadId,
    base: display.cost(baseCost),
    basePeriods: workloadPeriods(base.result, workloadId, [], display),
    experiments: [...trials].map(([kind, trial]) => ({ kind, ...costOf(trial) })),
    ...(combined === undefined ? {} : { combined: costOf(combined) }),
  }
}

/**
 * 업무 하나의 누적 금액이다. 모델 구성 실험으로 나눈 요청의 금액은 원래 업무에 합산하므로 workloadIds에 원래 업무와
 * 나눈 요청을 함께 전달한다. 기준 열과 실험 열에 같은 규칙을 적용해야 차이가 맞는다.
 */
function workloadTotal(result: MixResult, workloadIds: readonly string[]): CostValue {
  return sumCosts(
    result.periods.flatMap((period) =>
      period.workloads
        .filter((entry) => workloadIds.includes(entry.workloadId))
        .map((entry) => attributionOf(period, entry).cost),
    ),
  )
}

/**
 * 업무 하나의 기간별 금액과 근거다. 원래 요청(workloadId)과 모델 구성 실험으로 나눈 요청(routedIds)의 금액을 기간
 * 순서대로 나열하며, 금액은 업무 누적 금액과 같은 배분 규칙(attributionOf)을 사용한다.
 */
function workloadPeriods(
  result: MixResult,
  workloadId: string,
  routedIds: readonly string[],
  display: MoneyDisplay,
): ExperimentWorkloadPeriodDto[] {
  return result.periods.flatMap((period) =>
    period.workloads
      .filter((entry) => entry.workloadId === workloadId || routedIds.includes(entry.workloadId))
      .map((entry) => {
        const option = period.options.find(({ optionId }) => optionId === entry.optionId)
        const { cost, wholeOption } = attributionOf(period, entry)
        const evidence =
          option === undefined ? [] : workloadOptionEvidence(option, entry.workloadId)
        return {
          periodId: period.periodId,
          optionId: entry.optionId,
          routed: entry.workloadId !== workloadId,
          cost: display.cost(cost),
          evidence: wholeOption ? evidence.map(soleWorkloadBasis) : evidence,
        }
      }),
  )
}

/** 업무 하나의 기간 금액이다. wholeOption은 토큰이 없는 업무에 대안 비용 전체를 사용했는지 여부다. */
interface Attribution {
  readonly cost: CostValue
  readonly wholeOption: boolean
}

/**
 * 배분 가중치가 없는 업무의 금액이다. 상위 모델 비중이 0이면 원래 업무의 토큰이 0이 되어, 계산 엔진은 원래 대안의 공유
 * 비용(고정비)을 토큰 비중으로 배분하지 않고 적용 불가로 처리한다. 또한 좌석형 대안을 선택한 업무의 사용자 수가
 * 0명이면 좌석형 대안의 비용을 사용자 수 비중으로 배분하지 않는다. 반면 배분하지 않은 비용은 대안 합계에 남으므로,
 * 업무 금액에서 제외하면 업무별 차이의 합이 전체 차이와 달라진다. 따라서 배분 가중치가 없는 업무가 대안을 선택한
 * 유일한 업무이면 대안 비용 전체를 업무 금액으로 사용하고, 여러 업무가 함께 선택했으면 배분할 기준이 없으므로 미산정으로
 * 처리한다.
 */
function attributionOf(period: MixPeriodResult, entry: MixWorkloadCost): Attribution {
  const option = period.options.find(({ optionId }) => optionId === entry.optionId)
  if (
    option === undefined ||
    entry.cost.status !== 'not_applicable' ||
    option.sharedCost.status === 'not_applicable'
  ) {
    return { cost: entry.cost, wholeOption: false }
  }
  return option.workloadIds.length === 1
    ? { cost: option.cost, wholeOption: true }
    : { cost: unknownCost(REASON_CODES.zeroAllocationWeight, []), wholeOption: false }
}

/**
 * 배분 산식별로 대안 비용 전체를 업무 금액으로 사용한 규칙의 산식 ID와 배분 기준이다. 토큰 비중 배분은 토큰이 없는
 * 업무의 규칙을, 좌석형 대안의 사용자 수 비중 배분은 사용자가 없는 업무의 규칙을 기록한다.
 */
const SOLE_WORKLOAD_BASES: ReadonlyMap<
  string,
  { readonly formulaId: string; readonly basis: string }
> = new Map([
  [
    FORMULA_IDS.sharedAllocation,
    { formulaId: SOLE_WORKLOAD_ALLOCATION_FORMULA, basis: SOLE_WORKLOAD_ALLOCATION },
  ],
  [
    FORMULA_IDS.sharedUserAllocation,
    { formulaId: SOLE_SEAT_WORKLOAD_ALLOCATION_FORMULA, basis: SOLE_SEAT_WORKLOAD_ALLOCATION },
  ],
])

/**
 * 대안 비용 전체를 업무 금액으로 사용했으면 공유 비용 배분 근거의 산식 ID와 배분 기준을 그 규칙으로 바꾼다. 배분
 * 기준이 아닌 가정과 다른 근거는 바꾸지 않는다.
 */
function soleWorkloadBasis(evidence: EvidenceDto): EvidenceDto {
  const rule = SOLE_WORKLOAD_BASES.get(evidence.formulaId)
  if (rule === undefined) {
    return evidence
  }
  return {
    ...evidence,
    formulaId: rule.formulaId,
    assumptions: [
      ...evidence.assumptions.filter(({ code }) => code !== ASSUMPTION_CODES.allocationBasis),
      { code: ASSUMPTION_CODES.allocationBasis, value: rule.basis },
    ],
  }
}

function scopeDto(
  scope: ExperimentScope,
  origins: Readonly<Record<string, string>>,
): ExperimentScopeDto {
  const ref = (workloadId: string): ExperimentWorkloadRefDto => {
    const origin = Object.hasOwn(origins, workloadId) ? origins[workloadId] : undefined
    return origin === undefined
      ? { workloadId, routed: false }
      : { workloadId: origin, routed: true }
  }
  return {
    kind: scope.kind,
    applied: scope.applied.map(ref),
    skipped: scope.skipped.map(({ workloadId, ...detail }) => ({
      ...ref(workloadId),
      ...skipDto(detail),
    })),
    impacts: scope.impacts.map(impactDto),
  }
}

function skipDto(detail: SkipDetail): ExperimentSkipDto {
  return { reason: detail.reason, violations: detail.violations ?? [] }
}

function impactDto(impact: ExperimentImpact): ExperimentImpactDto {
  switch (impact.code) {
    case EXPERIMENT_IMPACT_CODES.qualityTierBelowRequired:
      return {
        code: impact.code,
        workloadId: impact.workloadId,
        share: impact.share.toString(),
        required: impact.required,
        offered: impact.offered,
      }
    case EXPERIMENT_IMPACT_CODES.responseSpeedUnconfirmed:
      return { code: impact.code, workloadId: impact.workloadId }
    case EXPERIMENT_IMPACT_CODES.commitmentMonths:
      return { code: impact.code, optionId: impact.optionId, months: impact.months.toString() }
    case EXPERIMENT_IMPACT_CODES.utilizationIncreased:
      return { code: impact.code, from: impact.from.toString(), to: impact.to.toString() }
    case EXPERIMENT_IMPACT_CODES.headroomReduced:
      return {
        code: impact.code,
        optionId: impact.optionId,
        from: impact.from.toString(),
        to: impact.to.toString(),
      }
  }
}

function sourcedDto(value: SourcedValue<Decimal>): { value: string; sourceRef?: string } {
  return {
    value: value.value.toString(),
    ...(value.sourceRef === undefined ? {} : { sourceRef: value.sourceRef }),
  }
}
