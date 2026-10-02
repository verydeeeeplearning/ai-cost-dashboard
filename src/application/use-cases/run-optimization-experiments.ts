import type {
  CombinedExperimentDto,
  ExperimentImpactDto,
  ExperimentOutcomeDto,
  ExperimentResultDto,
  ExperimentScopeDto,
  ExperimentSkipDto,
  ExperimentsViewDto,
  ExperimentTotalsDto,
  ExperimentWorkloadDto,
  ExperimentWorkloadPeriodDto,
  ExperimentWorkloadRefDto,
} from '@/application/dtos/experiments-view'
import { EXPERIMENT_SETTING_KEYS, type ScenarioInput } from '@/application/dtos/scenario-input'
import { DECISION_ENGINE_VERSION } from '@/application/engine-version'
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
  evaluateMix,
  evaluateExperimentApplication,
  evaluateMixInput,
  mixInputOf,
  workloadCumulative,
  type MixEvaluation,
} from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import {
  assessAdoptedImprovements,
  improvementPreviewOf,
} from '@/application/scenario/adopted-improvements'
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
import type { MixInput, MixResult } from '@/domain/services/mix'
import { EXPERIMENT_IMPACT_CODES } from '@/domain/shared/reason-codes'
import { sumCosts } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'

/**
 * 최적화 실험 화면의 데이터를 만든다. 켠 실험을 하나씩 현재 선택 조합의 복사본에 적용해 다시 계산하고, 계산할 수 있는
 * 실험을 모두 한 복사본에 적용한 결합 결과를 계산한다. 결합 결과는 실험별 절감액을 더하지 않고 다시 계산하며, 두 값의
 * 차이를 실험 간 중복 효과로 반환한다. 실험 설정은 이 화면의 계산 실행 ID에만 반영한다.
 */
export class RunOptimizationExperiments {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(
    input: ScenarioInput,
    options: { readonly adoption?: boolean } = {},
  ): Promise<Result<ExperimentsViewDto>> {
    return runUseCase(async () => {
      const prepared = await prepareScenario(input, this.dependencies, {
        ...(options.adoption ? { engineVersion: DECISION_ENGINE_VERSION } : {}),
        extraInput: (release, model) =>
          experimentsExtraInput(assessExperiments(input, release, model.options)),
      })
      const assessments = assessExperiments(input, prepared.release, prepared.model.options)
      const view = buildExperimentsView(prepared, assessments, options.adoption === true)
      if (
        !options.adoption ||
        view.combined?.cumulative.status !== 'calculated' ||
        assessments.some(({ status }) => status === 'invalid' || status === 'needs_input')
      )
        return view
      const rules = {
        ...input.adoptedImprovements,
        ...Object.fromEntries(
          assessments
            .filter(({ status }) => status === 'ready')
            .map(({ kind }) => [
              EXPERIMENT_SETTING_KEYS[kind],
              input.experiments![EXPERIMENT_SETTING_KEYS[kind]]!,
            ]),
        ),
      }
      return deepFreeze({
        ...view,
        adoption: await improvementPreviewOf(
          input,
          { mode: 'adopt', rules },
          this.dependencies.hasher,
        ),
      })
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
  adoption: boolean,
): ExperimentsViewDto {
  const baseInput = mixInputOf(model, model.input.selection)
  const base = evaluateMix(model, model.input.selection, 'selected')
  const baseline = evaluateMix(model, model.input.baselineSelection, 'baseline')
  const adopted = assessAdoptedImprovements(model.input, release, model.options).flatMap(
    ({ experiment }) => (experiment === undefined ? [] : [experiment]),
  )
  const ready = assessments.flatMap(({ experiment }) =>
    experiment === undefined ? [] : [experiment],
  )
  const trials = new Map<ExperimentKind, Trial>(
    ready.map((experiment) => [
      experiment.kind,
      trialOf(baseInput, [experiment], adopted, adoption),
    ]),
  )
  const combined = ready.length === 0 ? undefined : trialOf(baseInput, ready, adopted, adoption)
  // 결합 결과는 모델 구성 실험으로 나눈 요청에도 다른 실험을 적용하므로, 적용 가능 여부도 나눈 요청을 함께 판단한다.
  const routing = [...ready, ...adopted].find(
    (experiment): experiment is ModelRoutingExperiment => experiment.kind === 'model_routing',
  )
  return deepFreeze({
    record,
    base: totalsOf(base, display),
    baseline: totalsOf(baseline, display),
    experiments: assessments.map((assessment) =>
      resultOf(
        assessment,
        baseInput,
        base,
        trials.get(assessment.kind),
        display,
        routing,
        baseline,
      ),
    ),
    ...(combined === undefined
      ? {}
      : { combined: combinedOf(combined, ready, [...trials.values()], base, display, baseline) }),
    workloads: model.workloads.map(({ id }) => workloadOf(id, base, trials, combined, display)),
    gpuBase: {
      utilization: sourcedDto(release.gpuSizing.utilization),
      headroomFactor: sourcedDto(release.gpuSizing.headroomFactor),
    },
  })
}

function trialOf(
  input: MixInput,
  experiments: readonly Experiment[],
  adopted: readonly Experiment[],
  adoption: boolean,
): Trial {
  const final = [
    ...adopted.filter(({ kind }) => !experiments.some((proposal) => proposal.kind === kind)),
    ...experiments,
  ]
  const application = applyExperiments(input, final)
  return {
    application,
    evaluation:
      adopted.length === 0 && !adoption
        ? evaluateMixInput(application.input)
        : evaluateExperimentApplication(application, input.selection, input.options),
  }
}

function resultOf(
  assessment: ExperimentAssessment,
  baseInput: MixInput,
  base: MixEvaluation,
  trial: Trial | undefined,
  display: MoneyDisplay,
  routing: ModelRoutingExperiment | undefined,
  baseline: MixEvaluation,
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
    ...(trial === undefined ? {} : { outcome: outcomeOf(trial, base, display, baseline) }),
  }
}

/** 기간별 합계와 누적 금액이다. 조합 화면과 같은 매퍼로 대안별 기간 금액과 근거를 함께 만든다. */
function totalsOf(evaluation: MixEvaluation, display: MoneyDisplay): ExperimentTotalsDto {
  return toMixTotalsDto(evaluation, display)
}

function outcomeOf(
  trial: Trial,
  base: MixEvaluation,
  display: MoneyDisplay,
  baseline: MixEvaluation,
): ExperimentOutcomeDto {
  const comparison = compareWithBaseline(trial.evaluation.cumulative, base.cumulative)
  const originalComparison = compareWithBaseline(trial.evaluation.cumulative, baseline.cumulative)
  const { origins, scopes } = trial.application
  return {
    ...totalsOf(trial.evaluation, display),
    difference: display.cost(comparison.difference),
    changeRate: toRatioDto(comparison.changeRate),
    baselineDifference: display.cost(originalComparison.difference),
    baselineChangeRate: toRatioDto(originalComparison.changeRate),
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
  baseline: MixEvaluation,
): CombinedExperimentDto {
  const differenceOf = (trial: Trial) =>
    compareWithBaseline(trial.evaluation.cumulative, base.cumulative).difference
  const sumOfIndividual = sumCosts(individual.map(differenceOf))
  return {
    ...outcomeOf(combined, base, display, baseline),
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
  const baseCost = workloadCumulative(base.result, workloadId, base.application?.origins)
  const baseRoutedIds = Object.entries(base.application?.origins ?? {})
    .filter(([, origin]) => origin === workloadId)
    .map(([id]) => id)
  const costOf = (trial: Trial) => {
    const routedIds = Object.entries(trial.application.origins)
      .filter(([, origin]) => origin === workloadId)
      .map(([routedId]) => routedId)
    const cumulative = workloadCumulative(
      trial.evaluation.result,
      workloadId,
      trial.application.origins,
    )
    return {
      cumulative: display.cost(cumulative),
      difference: display.cost(compareWithBaseline(cumulative, baseCost).difference),
      periods: workloadPeriods(trial.evaluation.result, workloadId, routedIds, display),
    }
  }
  return {
    workloadId,
    base: display.cost(baseCost),
    basePeriods: workloadPeriods(base.result, workloadId, baseRoutedIds, display),
    experiments: [...trials].map(([kind, trial]) => ({ kind, ...costOf(trial) })),
    ...(combined === undefined ? {} : { combined: costOf(combined) }),
  }
}

/**
 * 업무 하나의 기간별 금액과 근거다. 원래 요청(workloadId)과 모델 구성 실험으로 나눈 요청(routedIds)의 금액을 기간
 * 순서대로 나열한다. 금액은 계산 엔진이 산정한 업무 금액(직접 비용과 공유 비용 배분액의 합)이므로, 업무 누적
 * 금액의 구성과 같다.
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
        return {
          periodId: period.periodId,
          optionId: entry.optionId,
          routed: entry.workloadId !== workloadId,
          cost: display.cost(entry.cost),
          evidence: option === undefined ? [] : workloadOptionEvidence(option, entry.workloadId),
        }
      }),
  )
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
