import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ComparisonDetailDto,
  ComparisonResultDto,
  ComparisonTargetDto,
} from '@/application/platform/dtos/comparisons'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredComparisonRun } from '@/application/platform/ports/comparisons'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  changeDimensionsOf,
  comparabilityIssues,
  compareRunAmounts,
  compareWorkloadAmounts,
  requestedKindIssues,
  type ComparisonIssue,
  type StoredComparisonKind,
} from '@/domain/platform/comparisons/comparison'
import { costOf } from '@/application/mappers/result-document'
import { toCostValueDto } from '@/application/mappers/domain-dto'
import { requireRun } from '../calculations/calculation-context'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import {
  amountDto,
  comparisonFactsOf,
  fingerprintOf,
  runAmountsOf,
  workloadAmountsOf,
} from './comparison-mappers'
import { comparisonDetail } from './read-stored-comparisons'

export interface CreateStoredComparisonRequest {
  readonly projectId: string
  readonly kind: StoredComparisonKind
  readonly baselineRunId: string
  /** 비교할 실행 2~10개다. 기준 실행을 포함하며, 배열 순서가 표시 순서다. */
  readonly runIds: readonly string[]
  readonly title?: string
}

const MIN_RUNS = 2
const MAX_RUNS = 10

function rejected(message: string, issues: readonly ComparisonIssue[] = []): never {
  throw new PlatformError('VALIDATION_FAILED', message, { details: { issues } })
}

/**
 * UC21: 같은 조직·프로젝트의 실행 2~10개와 기준 실행을 비교해 고정 결과를 저장한다. 먼저 실행 수·중복·기준 실행
 * 포함 여부를 확인하고, 모든 실행이 요청한 프로젝트에 속하는지 확인한다. 다음으로 기준 실행과 각 실행의 비교 가능성,
 * 요청한 종류와 실제 변경의 일치를 검사한다. 마지막으로 기간·누적·업무별 금액 차이와 참조 fingerprint를 저장하고
 * 감사 기록을 남긴다. 저장 뒤에는 현재 가격으로 다시 계산하지 않는다.
 */
export class CreateStoredComparison {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
      readonly hasher: Hasher
    },
  ) {}

  execute(
    context: RequestContext,
    request: CreateStoredComparisonRequest,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<ComparisonDetailDto> {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const runIds = request.runIds
        if (runIds.length < MIN_RUNS || runIds.length > MAX_RUNS)
          rejected('비교할 실행은 2~10개다.')
        if (new Set(runIds).size !== runIds.length) rejected('같은 실행을 두 번 선택할 수 없다.')
        if (!runIds.includes(request.baselineRunId)) rejected('기준 실행을 비교 실행에 포함한다.')
        const title = request.title?.trim() ?? ''
        if (title.length > 120) rejected('비교 이름은 120자 이하다.')
        const project = await requireProject(tx, context, request.projectId, 'comparison.create')
        const loaded = []
        for (const runId of runIds) {
          const found = await requireRun(tx, context, runId)
          if (found.project.id !== project.id) throw new PlatformError('NOT_FOUND')
          loaded.push(found)
        }
        const baseline = loaded.find(({ run }) => run.id === request.baselineRunId)!
        const left = comparisonFactsOf(baseline.run)
        const targets = loaded.filter(({ run }) => run.id !== request.baselineRunId)
        const issues = targets.flatMap(({ run }) => {
          const right = comparisonFactsOf(run)
          return [
            ...comparabilityIssues(left, right),
            ...requestedKindIssues(request.kind, changeDimensionsOf(left, right)),
          ].map((issue) => ({ ...issue, details: { ...issue.details, runId: run.id } }))
        })
        if (issues.length > 0) rejected('비교할 수 없는 실행이 있다.', issues)
        const currency = left.basis!.calculationCurrency
        const result: ComparisonResultDto = {
          currency,
          targets: targets.map(({ run }): ComparisonTargetDto => {
            const amounts = compareRunAmounts(
              runAmountsOf(baseline.run, currency),
              runAmountsOf(run, currency),
            )
            return {
              runId: run.id,
              dimensions: changeDimensionsOf(left, comparisonFactsOf(run)),
              periods: amounts.periods.map((period) => ({
                periodId: period.periodId,
                label: period.label,
                ...amountDto(period),
              })),
              cumulative: amountDto(amounts.cumulative),
              workloads: compareWorkloadAmounts(
                workloadAmountsOf(baseline.run, currency),
                workloadAmountsOf(run, currency),
              ).map((row) => ({
                ...row,
                difference: row.difference === null ? null : costOf(toCostValueDto(row.difference)),
              })),
            }
          }),
        }
        const id = this.dependencies.ids.next()
        const resultHash = await this.dependencies.hasher.sha256Hex(canonicalJson(result))
        const runs: StoredComparisonRun[] = loaded.map(({ run, revision, scenario }, position) => ({
          comparisonId: id,
          organizationId: project.organizationId,
          projectId: project.id,
          scenarioId: scenario.id,
          revisionId: revision.id,
          runId: run.id,
          position,
          isBaseline: run.id === request.baselineRunId,
        }))
        const comparison = {
          id,
          organizationId: project.organizationId,
          projectId: project.id,
          kind: request.kind,
          title: title === '' ? null : title,
          baselineRunId: request.baselineRunId,
          runIds: [...runIds],
          referenceFingerprints: loaded.map(({ run }) => fingerprintOf(run)),
          result,
          resultHash,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          requestId: context.requestId,
        }
        await tx.comparisons.insert(comparison, runs)
        await recordAuditEvent(
          context,
          {
            organizationId: project.organizationId,
            action: 'comparison.created',
            targetId: id,
            details: {
              kind: request.kind,
              baselineRunId: request.baselineRunId,
              runIds: [...runIds],
              resultHash,
            },
          },
          tx.audit,
        )
        return comparisonDetail(tx, comparison, runs)
      },
    )
  }
}
