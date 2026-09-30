import { checkOrganizationAccess } from '@/application/platform/access-guard'
import type {
  ComparisonDetailDto,
  ComparisonFingerprintDto,
  ComparisonResultDto,
  ComparisonSummaryDto,
} from '@/application/platform/dtos/comparisons'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  StoredComparison,
  StoredComparisonRun,
} from '@/application/platform/ports/comparisons'
import type { CursorPage } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  STORED_COMPARISON_KINDS,
  type StoredComparisonKind,
} from '@/domain/platform/comparisons/comparison'
import { requireProject, requirePage, withProjectTransaction } from '../projects/project-context'

function baseOf(comparison: StoredComparison): Omit<ComparisonSummaryDto, 'runCount'> {
  return {
    id: comparison.id,
    projectId: comparison.projectId,
    kind: comparison.kind,
    title: comparison.title,
    baselineRunId: comparison.baselineRunId,
    createdAt: comparison.createdAt.toISOString(),
  }
}

/** 저장 비교의 상세 응답이다. 시나리오 이름과 개정 번호만 현재 값을 읽고, 금액과 참조는 저장한 값을 사용한다. */
export async function comparisonDetail(
  tx: ProjectTransactionalPorts,
  comparison: StoredComparison,
  runs: readonly StoredComparisonRun[],
): Promise<ComparisonDetailDto> {
  const organizations = [comparison.organizationId]
  const rows = await Promise.all(
    [...runs]
      .sort((left, right) => left.position - right.position)
      .map(async (run) => {
        const [scenario, revision] = await Promise.all([
          tx.scenarios.findInOrganizations(run.scenarioId, organizations),
          tx.revisions.findInOrganizations(run.revisionId, organizations),
        ])
        if (scenario === null || revision === null) throw new PlatformError('INTEGRITY_VIOLATION')
        return {
          runId: run.runId,
          position: run.position,
          isBaseline: run.isBaseline,
          scenarioId: scenario.id,
          scenarioName: scenario.name,
          revisionId: revision.id,
          revisionNumber: revision.number,
        }
      }),
  )
  return {
    ...baseOf(comparison),
    runs: rows,
    referenceFingerprints: comparison.referenceFingerprints as ComparisonFingerprintDto[],
    result: comparison.result as ComparisonResultDto,
    resultHash: comparison.resultHash,
  }
}

/** UC22(J2): 저장한 비교를 읽는다. 다른 조직의 비교는 존재를 알리지 않는다. */
export class GetStoredComparison {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}

  execute(context: RequestContext, id: string): Promise<ComparisonDetailDto> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      const access = await checkOrganizationAccess(
        context.actor,
        'comparison.read',
        id,
        async (target, ids) =>
          (await tx.comparisons.findInOrganizations(target, ids))?.comparison ?? null,
      )
      if (!access.ok) throw access.error
      await requireProject(tx, context, access.resource.projectId, 'comparison.read')
      const found = await tx.comparisons.findInOrganizations(id, [access.resource.organizationId])
      if (found === null) throw new PlatformError('NOT_FOUND')
      return comparisonDetail(tx, found.comparison, found.runs)
    })
  }
}

export interface ListStoredComparisonsQuery {
  readonly limit: number
  readonly cursor?: string | null
  readonly kind?: string
}

/** UC22(J3): 프로젝트의 저장 비교를 최신 순서로 나열한다. 종류로 거를 수 있다. */
export class ListStoredComparisons {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}

  execute(
    context: RequestContext,
    projectId: string,
    query: ListStoredComparisonsQuery,
  ): Promise<CursorPage<ComparisonSummaryDto>> {
    return withProjectTransaction(this.unitOfWork, null, context, false, async (tx) => {
      requirePage(query.limit)
      if (
        query.kind !== undefined &&
        !(STORED_COMPARISON_KINDS as readonly string[]).includes(query.kind)
      )
        throw new PlatformError('VALIDATION_FAILED', '비교 종류를 확인한다.')
      const project = await requireProject(tx, context, projectId, 'comparison.read')
      const page = await tx.comparisons.listByProject(project.organizationId, project.id, {
        limit: query.limit,
        ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        ...(query.kind === undefined ? {} : { kind: query.kind as StoredComparisonKind }),
      })
      return {
        items: page.items.map((row) => ({ ...baseOf(row), runCount: row.runCount })),
        nextCursor: page.nextCursor,
      }
    })
  }
}
