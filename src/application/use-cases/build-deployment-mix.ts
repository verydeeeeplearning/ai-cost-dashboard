import type { EvidenceDto } from '@/application/dtos/common'
import type {
  CellPeriodCostDto,
  MixCellDto,
  MixViewDto,
  UnconfirmedDto,
} from '@/application/dtos/mix-view'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { toEvidenceDto, toRatioDto } from '@/application/mappers/domain-dto'
import { toComparabilityDto, toMixTotalsDto } from '@/application/mappers/mix-dto'
import type { MoneyDisplay } from '@/application/mappers/money-display'
import {
  comparabilityOf,
  evaluateMix,
  workloadCumulative,
  type MixEvaluation,
} from '@/application/scenario/mix-evaluation'
import {
  prepareScenario,
  runUseCase,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import type { ScenarioModel } from '@/application/scenario/scenario-model'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import type { Workload } from '@/domain/entities/workload'
import { evaluateEligibility, type UnconfirmedCondition } from '@/domain/policies/eligibility'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import { judgeDominance } from '@/domain/services/dominance'
import type { MixPeriodResult } from '@/domain/services/mix'
import { COST_COMPONENTS } from '@/domain/value-objects/cost-boundary'
import type { CostValue } from '@/domain/value-objects/cost-value'

/**
 * 업무별 조합 화면의 데이터를 만든다. 선택 조합과 기준안의 기간별 합계, 누적 금액, 차이를 계산하고,
 * 칸마다 그 칸을 선택했을 때의 업무 배분 금액과 조합 합계의 변화를 계산 엔진으로 계산한다.
 */
export class BuildDeploymentMix {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(input: ScenarioInput): Promise<Result<MixViewDto>> {
    return runUseCase(async () => buildMixView(await prepareScenario(input, this.dependencies)))
  }
}

/** 준비한 시나리오의 업무별 조합을 만든다. 보고서도 이 함수로 조합을 만든다. */
export function buildMixView({ model, record, display }: PreparedScenario): MixViewDto {
  const { selection, baselineSelection } = model.input
  const selected = evaluateMix(model, selection)
  const baseline = evaluateMix(model, baselineSelection)
  const comparison = compareWithBaseline(selected.cumulative, baseline.cumulative)
  return deepFreeze({
    record,
    cells: model.workloads.flatMap((workload) => workloadCells(model, selected, workload, display)),
    selected: toMixTotalsDto(selected, display),
    baseline: toMixTotalsDto(baseline, display),
    difference: display.cost(comparison.difference),
    changeRate: toRatioDto(comparison.changeRate),
    comparability: toComparabilityDto(
      comparabilityOf(model, [selection, baselineSelection], record.inputHash),
    ),
  })
}

/** 칸의 표시 데이터와 우위 판정에 사용할 선택 시 합계다. 조건을 충족하지 않는 칸은 합계가 없다. */
interface CellDraft {
  readonly cell: Omit<MixCellDto, 'dominatedBy' | 'shownWhenDominantOnly'>
  readonly option: DeploymentOption
  readonly totalIfSelected?: CostValue
}

/**
 * 업무 하나의 칸을 만들고, 선택 시 합계, 품질 등급, 확인 필요 조건으로 우위를 판정한다. 선택 시 합계는 공유 GPU의
 * 추가 비용을 반영하므로 업무 배분 금액보다 판정 기준에 적합하다. 선택 칸과 기준안 칸은 우위를 잃어도 표시한다.
 */
function workloadCells(
  model: ScenarioModel,
  selected: MixEvaluation,
  workload: Workload,
  display: MoneyDisplay,
): MixCellDto[] {
  const drafts = model.options.map((option) => mixCell(model, selected, workload, option, display))
  const pinned = [model.input.selection[workload.id], model.input.baselineSelection[workload.id]]
  const judgments = judgeDominance(
    drafts.flatMap(({ cell, option, totalIfSelected }) =>
      totalIfSelected === undefined
        ? []
        : [
            {
              optionId: option.id,
              qualityTier: option.qualityTier,
              cost: totalIfSelected,
              unconfirmed: cell.unconfirmed.map(({ code }) => code),
            },
          ],
    ),
    new Set(pinned.filter((optionId) => optionId !== undefined)),
  )
  return drafts.map(({ cell }) => {
    const judgment = judgments.find(({ optionId }) => optionId === cell.optionId)
    return {
      ...cell,
      ...(judgment?.dominatedBy === undefined ? {} : { dominatedBy: judgment.dominatedBy }),
      shownWhenDominantOnly: judgment?.shown ?? false,
    }
  })
}

function toUnconfirmedDto(condition: UnconfirmedCondition): UnconfirmedDto {
  return 'required' in condition
    ? { code: condition.code, required: condition.required.toString() }
    : { code: condition.code }
}

function mixCell(
  model: ScenarioModel,
  selected: MixEvaluation,
  workload: Workload,
  option: DeploymentOption,
  display: MoneyDisplay,
): CellDraft {
  const eligibility = evaluateEligibility(workload, option)
  const isSelected = model.input.selection[workload.id] === option.id
  const cell = {
    workloadId: workload.id,
    optionId: option.id,
    eligible: eligibility.eligible,
    violations: eligibility.eligible
      ? []
      : eligibility.violations.map(({ code, required, offered }) => ({
          code,
          required: required.toString(),
          offered: offered.toString(),
        })),
    unconfirmed: eligibility.eligible ? (eligibility.unconfirmed ?? []).map(toUnconfirmedDto) : [],
    selected: isSelected,
    baseline: model.input.baselineSelection[workload.id] === option.id,
  }
  if (!eligibility.eligible) {
    return { cell, option }
  }
  const candidate = isSelected
    ? selected
    : evaluateMix(model, { ...model.input.selection, [workload.id]: option.id })
  return {
    cell: {
      ...cell,
      periods: candidate.result.periods.flatMap((period) =>
        cellPeriods(model, period, workload.id, display),
      ),
      cumulative: display.cost(workloadCumulative(candidate.result, workload.id)),
      totalIfSelected: display.cost(candidate.cumulative),
      deltaIfSelected: display.cost(
        compareWithBaseline(candidate.cumulative, selected.cumulative).difference,
      ),
    },
    option,
    totalIfSelected: candidate.cumulative,
  }
}

function cellPeriods(
  model: ScenarioModel,
  period: MixPeriodResult,
  workloadId: string,
  display: MoneyDisplay,
): CellPeriodCostDto[] {
  return period.workloads
    .filter((item) => item.workloadId === workloadId)
    .map((item) => ({
      periodId: period.periodId,
      cost: display.cost(item.cost),
      evidence: [
        ...model.demands
          .filter(
            (demand) => demand.workloadId === workloadId && demand.periodId === period.periodId,
          )
          .map((demand) => toEvidenceDto(demand.result.evidence)),
        ...period.options
          .filter((option) => option.optionId === item.optionId)
          .flatMap((option) => optionEvidence(option, workloadId)),
      ],
    }))
}

/**
 * 업무 배분 금액의 근거를 계산 순서대로 나열한다. 업무별 직접 비용(API 토큰 비용), GPU 수, 공유 비용의
 * 요소별 금액, 공유 비용의 업무별 배분 순서다. 공유 비용이 없는 대안은 배분 근거가 없다.
 */
function optionEvidence(
  option: MixPeriodResult['options'][number],
  workloadId: string,
): EvidenceDto[] {
  const direct = option.directCosts
    .filter((cost) => cost.workloadId === workloadId)
    .map(({ calculation }) => toEvidenceDto(calculation.evidence))
  if (option.sharedCost.status === 'not_applicable') {
    return direct
  }
  const { selfHostPeriod } = option
  return [
    ...direct,
    ...(selfHostPeriod === undefined ? [] : [toEvidenceDto(selfHostPeriod.sizing.evidence)]),
    ...COST_COMPONENTS.flatMap((component) => {
      const calculation = option.sharedComponents[component]
      return calculation === undefined ? [] : [toEvidenceDto(calculation.evidence)]
    }),
    toEvidenceDto(option.allocation.evidence),
  ]
}
