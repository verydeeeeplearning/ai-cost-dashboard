import type { DecisionDraft } from '@/application/scenario/decision-draft'
import { draftForWorkloadSet, prepareDecisionDraft } from '@/application/scenario/decision-draft'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  WorkloadOverviewDto,
  ScenarioOverviewDto,
  WorkloadSetDto,
} from '@/application/dtos/scenario-overview'
import { ApplicationError, type FieldIssue, type Result } from '@/application/errors'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { userBasisOf } from '@/application/reference-data/reference-release'
import { DEMAND_PROFILE_FIELDS } from '@/application/dtos/scenario-input'
import { buildScenarioDemand } from '@/application/scenario/scenario-model'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { toEvidenceDto } from '@/application/mappers/domain-dto'

export interface DecisionWorkloadsDto {
  readonly releaseId: string
  readonly title: string
  readonly workloadSets: readonly WorkloadSetDto[]
  readonly workloadSetId: string | null
  readonly periods: ScenarioOverviewDto['periods']
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly emptyDraft: DecisionDraft
  readonly issues: readonly FieldIssue[]
  readonly options: readonly { readonly id: string; readonly name: string; readonly kind: string }[]
  readonly canSetBaseline: boolean
}

/** 초안의 참고값과 확인한 업무 수요만 조회한다. 일반 견적 계산이나 예시 생성은 호출하지 않는다. */
export class ReadDecisionWorkloads {
  constructor(private readonly dependencies: { readonly referenceData: ReferenceDataRepository }) {}
  execute(draft: DecisionDraft): Promise<Result<DecisionWorkloadsDto>> {
    return runUseCase(async () => {
      const original = await this.dependencies.referenceData.getRelease(draft.releaseId)
      const base = {
        releaseId: original.releaseId,
        title: original.title,
        workloadSets: original.workloadSets.map(({ id, name, description }) => ({
          id,
          name,
          description,
        })),
        workloadSetId: draft.workloadSetId,
      }
      if (draft.workloadSetId === null)
        return {
          ...base,
          periods: [],
          workloads: [],
          emptyDraft: draft,
          issues: [],
          options: [],
          canSetBaseline: false,
        }
      const release = scopeRelease(original, draft.workloadSetId)
      if (release === undefined)
        throw new ApplicationError('INVALID_SCENARIO', '기준자료에 없는 견적 방식이다.')
      const prepared = prepareDecisionDraft(draft, release)
      const options = [
        ...release.options.map(({ id, name, kind }) => ({ id, name, kind })),
        ...(draft.apiOptions ?? []).map((row) => ({
          id: row.id,
          name: `${row.modelId} · 구체 API`,
          kind: 'api',
        })),
        ...(draft.hardwareOptions ?? []).map((row) => ({
          id: row.optionId,
          name: `${row.modelKey} · ${row.hardwareId}`,
          kind: 'gpu',
        })),
      ]
      return {
        ...base,
        emptyDraft: draftForWorkloadSet(draft, release),
        issues: prepared.issues,
        options,
        canSetBaseline:
          draft.baselineSelection === null &&
          draft.pricingCondition !== null &&
          (prepared.status === 'demand-ready' || prepared.status === 'ready') &&
          prepared.issues.length === 0 &&
          release.workloads.every((row) =>
            options.some((option) => option.id === draft.selection[row.id]),
          ),
        periods: release.periods.map((row) => ({
          periodId: row.periodId,
          label: row.label,
          months: row.months.value.toString(),
          employees:
            draft.periods.find((value) => value.periodId === row.periodId)?.employees ?? '',
        })),
        workloads: release.workloads.map((template) => {
          const entry = draft.workloads.find((row) => row.workloadId === template.id)
          const candidate = prepareDecisionDraft(draft, release, template.id)
          const model =
            candidate.status === 'demand-ready' || candidate.status === 'ready'
              ? buildScenarioDemand(candidate.candidateInput, { ...release, workloads: [template] })
              : null
          return {
            workloadId: template.id,
            name: template.name,
            description: template.description,
            userBasis: userBasisOf(template),
            requiredTier: entry?.requiredTier ?? null,
            defaultRequiredTier: template.requiredTier.value,
            dataRequirement: entry?.dataRequirement ?? 'any',
            usageMode: template.usageMode,
            ...(model?.workloads[0]?.responseTarget === undefined
              ? {}
              : {
                  responseTarget: {
                    outputTokens: model.workloads[0].responseTarget.outputTokens.toString(),
                    completionSeconds:
                      model.workloads[0].responseTarget.completionSeconds.toString(),
                    interactivity: model.workloads[0].responseTarget.interactivity.toString(),
                  },
                }),
            demandProfile: Object.fromEntries(
              DEMAND_PROFILE_FIELDS.map((field) => [
                field,
                {
                  value: entry?.demand?.[field] ?? '',
                  defaultValue: template.demandProfile[field].value.toString(),
                  sourceRef: template.demandProfile[field].sourceRef,
                  userInput:
                    entry?.demand?.[field] !== undefined &&
                    entry.demand[field] !== '' &&
                    entry.demand[field] !== template.demandProfile[field].value.toString(),
                },
              ]),
            ) as WorkloadOverviewDto['demandProfile'],
            demand:
              model?.demands.map((row) => ({
                periodId: row.periodId,
                employees: row.employees.toString(),
                ...('participationRate' in row
                  ? { participationRate: row.participationRate!.toString() }
                  : {}),
                users: row.result.users.toString(),
                monthlyInputTokens: row.result.monthly.input.toString(),
                monthlyOutputTokens: row.result.monthly.output.toString(),
                monthlyTotalTokens: row.result.monthly.input
                  .plus(row.result.monthly.output)
                  .toString(),
                evidence: toEvidenceDto(row.result.evidence),
              })) ?? [],
          }
        }),
      }
    })
  }
}
