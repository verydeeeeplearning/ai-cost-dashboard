import {
  scenarioSchemaVersionOf,
  type ScenarioInput,
  type ModelPerformanceSelectionInput,
} from '@/application/dtos/scenario-input'
import { loadModelPerformanceReferences } from '@/application/scenario/model-performance-references'
import type { CostValueDto } from '@/application/dtos/common'
import { ApplicationError, type Result } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { buildScenarioDemand, concreteApiOptionsOf } from '@/application/scenario/scenario-model'
import {
  validateCandidateDemand,
  validateScenarioDemand,
} from '@/application/scenario/scenario-validation'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { apiPriceQuery } from '@/domain/services/api-cost'
import { reportOf } from './build-report'

export interface ApplyApiCandidateRequest {
  readonly workloadId: string
  readonly modelId: string
  readonly sourceOptionId: string
  readonly priceRevisionId?: string
  readonly releaseId: string
  readonly valuationDate: string
  readonly target?: 'selection' | 'baseline'
}
export interface ApiCandidateApplication<T> {
  readonly input: T
  readonly releaseChanged: boolean
  readonly beforeCost?: CostValueDto
  readonly afterCost?: CostValueDto
}

/** 구체 모델과 원래 공급 가격을 묶어 한 업무에 적용한다. 부분 초안에 기준안을 만들지 않는다. */
export class ApplyApiCandidate {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  adoptPerformance<T extends ScenarioInput | DecisionDraft>(
    input: T,
    selection: ModelPerformanceSelectionInput,
    valuationDate: string,
  ): Promise<Result<T>> {
    return runUseCase(async () => {
      const original = await this.dependencies.referenceData.getRelease(input.releaseId)
      const release =
        input.workloadSetId === null ? undefined : scopeRelease(original, input.workloadSetId)
      if (release === undefined)
        throw new ApplicationError('INVALID_SCENARIO', '성능 근거를 사용할 견적 방식을 선택한다.')
      const references = {
        ...(input.references ?? {
          publicReleaseId: input.releaseId,
          contractReleaseId: null,
          contractPolicy: 'public_only' as const,
          valuationDate,
          exchangeRateRevisionId: null,
          throughputSelections: [],
        }),
        modelPerformanceSelections: [
          ...(input.references?.modelPerformanceSelections ?? []).filter(
            (row) => row.modelId !== selection.modelId,
          ),
          selection,
        ],
      }
      const changed = {
        ...input,
        references,
        ...('schemaVersion' in input ? { schemaVersion: 6 as const } : {}),
      } as T
      await loadModelPerformanceReferences(changed, this.dependencies, release)
      if ('schemaVersion' in changed) await prepareScenario(changed, this.dependencies)
      return deepFreeze(structuredClone(changed))
    })
  }

  execute<T extends ScenarioInput | DecisionDraft>(
    input: T,
    request: ApplyApiCandidateRequest,
  ): Promise<Result<ApiCandidateApplication<T>>> {
    return runUseCase(async () => {
      const invalid = (message: string) => new ApplicationError('INVALID_SCENARIO', message)
      const original = await this.dependencies.referenceData.getRelease(request.releaseId)
      const releaseChanged = request.releaseId !== input.releaseId
      if (
        releaseChanged &&
        (await this.dependencies.referenceData.listReleases()).find(
          (row) => row.releaseId === request.releaseId,
        )?.withdrawal !== undefined
      )
        throw invalid('철회한 기준자료로 새 비교안을 만들 수 없다.')
      const release =
        input.workloadSetId === null ? undefined : scopeRelease(original, input.workloadSetId)
      if (release === undefined) throw invalid('현재 견적 방식과 비교할 기준자료를 확인한다.')
      const target = input.workloads.find((row) => row.workloadId === request.workloadId)
      if (target === undefined) throw invalid('적용할 업무를 선택한다.')
      if (request.target === 'baseline' && input.baselineSelection === null)
        throw invalid('최초 기준 조합을 먼저 설정한다.')
      const demandInput = {
        ...input,
        releaseId: request.releaseId,
        workloadSetId: release.workloadSet.id,
        workloads: [target],
      }
      const scoped = {
        ...release,
        workloads: release.workloads.filter((row) => row.id === target.workloadId),
      }
      const demandIssues =
        'schemaVersion' in input
          ? validateScenarioDemand(demandInput, scoped)
          : validateCandidateDemand(demandInput, scoped)
      if (scoped.workloads.length === 0 || demandIssues.length > 0)
        throw new ApplicationError('INVALID_SCENARIO', '업무 수요를 확인한다.', demandIssues)
      const base = input.references ?? {
        publicReleaseId: input.releaseId,
        contractReleaseId: null,
        contractPolicy: 'public_only' as const,
        valuationDate: request.valuationDate,
        exchangeRateRevisionId: null,
        throughputSelections: [],
      }
      const references = releaseChanged
        ? {
            ...base,
            publicReleaseId: request.releaseId,
            contractReleaseId: null,
            contractPolicy: 'public_only' as const,
          }
        : base
      const existing = input.apiOptions?.find(
        (row) =>
          row.modelId === request.modelId &&
          row.sourceOptionId === request.sourceOptionId &&
          (references.vendorPriceSelections?.find((choice) => choice.optionId === row.id)
            ?.priceRevisionId ?? null) === (request.priceRevisionId ?? null),
      )
      const id =
        existing?.id ??
        `api-${(await this.dependencies.hasher.sha256Hex(canonicalJson({ releaseId: request.releaseId, modelId: request.modelId, sourceOptionId: request.sourceOptionId, priceRevisionId: request.priceRevisionId ?? null }))).slice(0, 24)}`
      const apiOptions =
        existing === undefined
          ? [
              ...(input.apiOptions ?? []),
              { id, modelId: request.modelId, sourceOptionId: request.sourceOptionId },
            ]
          : input.apiOptions!
      const selectedReferences = {
        ...references,
        vendorPriceSelections: [
          ...(references.vendorPriceSelections ?? []).filter((row) => row.optionId !== id),
          ...(request.priceRevisionId === undefined
            ? []
            : [{ optionId: id, priceRevisionId: request.priceRevisionId }]),
        ],
      }
      const bindingInput = {
        ...input,
        schemaVersion: 6 as const,
        apiOptions,
        references: selectedReferences,
      }
      const option = concreteApiOptionsOf(bindingInput, release).find((row) => row.id === id)
      if (option === undefined) throw invalid('개별 모델의 가격 근거가 없다.')
      const workload = buildScenarioDemand(demandInput, scoped).workloads[0]!
      if (option.priceSelection !== undefined) {
        if (
          request.priceRevisionId !== undefined &&
          !option.priceSelection.revisions.some((row) => row.id === request.priceRevisionId)
        )
          throw invalid('선택한 공급 가격 개정이 없다.')
        for (const dimension of ['input_token', 'output_token'] as const)
          if (
            resolvePrice(
              {
                ...apiPriceQuery(
                  option.priceSelection,
                  false,
                  workload.demandProfile.inputTokensPerRequest,
                ),
                dimension,
              },
              option.priceSelection.revisions,
            ).status !== 'resolved'
          )
            throw invalid('선택한 공급 경로의 입력·출력 가격을 확인한다.')
      } else if (request.priceRevisionId !== undefined)
        throw invalid('공급 가격 개정이 없는 대안이다.')
      if (!evaluateEligibility(workload, option).eligible)
        throw invalid('대상 업무의 품질·데이터·응답 조건을 충족하지 못한다.')
      const changed = {
        ...input,
        releaseId: request.releaseId,
        apiOptions,
        references: selectedReferences,
        ...(request.target === 'baseline'
          ? { baselineSelection: { ...input.baselineSelection, [request.workloadId]: id } }
          : { selection: { ...input.selection, [request.workloadId]: id } }),
        ...('schemaVersion' in input
          ? { schemaVersion: scenarioSchemaVersionOf(bindingInput) }
          : {}),
      } as T
      let beforeCost: CostValueDto | undefined, afterCost: CostValueDto | undefined
      if ('schemaVersion' in changed) {
        const prepared = await prepareScenario(changed, this.dependencies)
        if (releaseChanged || request.target === 'baseline') {
          const kind = request.target === 'baseline' ? 'baseline' : 'selected'
          beforeCost = reportOf(await prepareScenario(input as ScenarioInput, this.dependencies))
            .mix[kind].cumulative
          afterCost = reportOf(prepared).mix[kind].cumulative
        }
      }
      return deepFreeze({
        input: structuredClone(changed),
        releaseChanged,
        ...(beforeCost === undefined ? {} : { beforeCost, afterCost }),
      })
    })
  }
}
