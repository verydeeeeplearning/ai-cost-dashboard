import {
  BASE_SCENARIO_SCHEMA_VERSION,
  REFERENCE_SCENARIO_SCHEMA_VERSION,
  SCENARIO_SCHEMA_VERSION,
  DEMAND_PROFILE_FIELDS,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  issue,
  validateScenarioDemand,
  validateScenarioFields,
  type ScenarioDemandInput,
} from './scenario-validation'

/** 로컬 초안이다. 숫자의 빈 문자열과 미선택을 유지하며 서버 저장 입력으로 사용하지 않는다. */
export type DecisionDraft = Omit<
  ScenarioInput,
  'schemaVersion' | 'workloadSetId' | 'pricingCondition' | 'baselineSelection'
> & {
  readonly workloadSetId: string | null
  readonly pricingCondition: ScenarioInput['pricingCondition'] | null
  readonly baselineSelection: ScenarioInput['baselineSelection'] | null
}

/** 후보 비교에 필요한 수요다. 선택과 기준 조합을 만들지 않는다. */
export type CandidateDemandInput = ScenarioDemandInput & Pick<ScenarioInput, 'references'>

export type DecisionDraftPreparation =
  | { readonly status: 'empty' | 'partial'; readonly issues: readonly FieldIssue[] }
  | {
      readonly status: 'demand-ready'
      readonly issues: readonly FieldIssue[]
      readonly candidateInput: CandidateDemandInput
    }
  | {
      readonly status: 'ready'
      readonly issues: readonly FieldIssue[]
      readonly candidateInput: CandidateDemandInput
      readonly input: ScenarioInput
    }

export function createDecisionDraft(releaseId: string): DecisionDraft {
  return {
    releaseId,
    workloadSetId: null,
    pricingCondition: null,
    periods: [],
    workloads: [],
    selection: {},
    baselineSelection: null,
  }
}

/** 현재 기간·업무 ID만 준비한다. 조직 숫자와 참고 수요 가정을 채우지 않는다. */
export function draftForWorkloadSet(draft: DecisionDraft, release: ScopedRelease): DecisionDraft {
  return {
    ...draft,
    releaseId: release.releaseId,
    workloadSetId: release.workloadSet.id,
    periods: release.periods.map((row) => ({ periodId: row.periodId, employees: '' })),
    workloads: release.workloads.map((row) => ({
      workloadId: row.id,
      requiredTier: null,
      dataRequirement: 'any',
      ...('users' in row
        ? { users: Object.fromEntries(release.periods.map((period) => [period.periodId, ''])) }
        : {
            participationRates: Object.fromEntries(
              release.periods.map((period) => [period.periodId, '']),
            ),
          }),
      demand: Object.fromEntries(DEMAND_PROFILE_FIELDS.map((field) => [field, ''])),
    })),
    selection: {},
    baselineSelection: null,
  }
}

export function prepareDecisionDraft(
  draft: DecisionDraft,
  release: ScopedRelease,
  workloadId?: string,
): DecisionDraftPreparation {
  if (draft.workloadSetId === null)
    return {
      status: draft.periods.length === 0 && draft.workloads.length === 0 ? 'empty' : 'partial',
      issues: [issue('workloadSetId', 'MISSING', '견적 방식을 선택한다')],
    }
  const scope =
    workloadId === undefined
      ? release
      : { ...release, workloads: release.workloads.filter((row) => row.id === workloadId) }
  if (scope.workloads.length === 0)
    return {
      status: 'partial',
      issues: [issue('workloadId', 'UNKNOWN_WORKLOAD', '기준자료에 없는 업무다')],
    }
  const workloads =
    workloadId === undefined
      ? draft.workloads
      : draft.workloads.filter((row) => row.workloadId === workloadId)
  const candidateInput: CandidateDemandInput = {
    releaseId: draft.releaseId,
    workloadSetId: draft.workloadSetId,
    periods: draft.periods,
    workloads,
    ...(draft.references === undefined ? {} : { references: draft.references }),
  }
  const issues = [
    ...validateScenarioDemand(candidateInput, scope),
    ...workloads.flatMap((row) =>
      DEMAND_PROFILE_FIELDS.flatMap((field) =>
        row.demand?.[field] === undefined || row.demand[field] === ''
          ? [
              issue(
                `workloads.${row.workloadId}.demand.${field}`,
                'MISSING',
                '수요 가정을 입력하거나 참고값을 명시적으로 적용한다',
              ),
            ]
          : [],
      ),
    ),
  ]
  if (issues.length > 0) return { status: 'partial', issues }
  if (
    workloadId !== undefined ||
    draft.pricingCondition === null ||
    draft.baselineSelection === null
  )
    return { status: 'demand-ready', candidateInput, issues: [] }
  const input: ScenarioInput = {
    ...draft,
    workloadSetId: draft.workloadSetId,
    pricingCondition: draft.pricingCondition,
    baselineSelection: draft.baselineSelection,
    schemaVersion:
      draft.references !== undefined
        ? REFERENCE_SCENARIO_SCHEMA_VERSION
        : (draft.hardwareOptions?.length ?? 0) > 0
          ? SCENARIO_SCHEMA_VERSION
          : BASE_SCENARIO_SCHEMA_VERSION,
  }
  const completeIssues = validateScenarioFields(input, release)
  return completeIssues.length > 0
    ? { status: 'demand-ready', candidateInput, issues: completeIssues }
    : { status: 'ready', candidateInput, input, issues: [] }
}
