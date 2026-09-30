import type { StoredComparisonKind } from '@/domain/platform/comparisons/comparison'
import type { CursorPage } from './project-repositories'

/** 저장 비교다. 결과와 참조 fingerprint는 저장할 때 고정한다. */
export interface StoredComparison {
  readonly id: string
  readonly organizationId: string
  readonly projectId: string
  readonly kind: StoredComparisonKind
  readonly title: string | null
  readonly baselineRunId: string
  readonly runIds: readonly string[]
  readonly referenceFingerprints: unknown
  readonly result: unknown
  readonly resultHash: string
  readonly createdBy: string
  readonly createdAt: Date
  readonly requestId: string
}

/** 비교에 연결한 실행이다. position은 요청한 실행 순서(0부터)다. */
export interface StoredComparisonRun {
  readonly comparisonId: string
  readonly organizationId: string
  readonly projectId: string
  readonly scenarioId: string
  readonly revisionId: string
  readonly runId: string
  readonly position: number
  readonly isBaseline: boolean
}

export interface ComparisonSummaryRow extends StoredComparison {
  readonly runCount: number
}

export interface ComparisonListQuery {
  readonly limit: number
  readonly cursor?: string | null
  readonly kind?: StoredComparisonKind
}

/** 저장 비교 저장소다. 비교와 실행 연결은 같은 트랜잭션에서 저장하고, 저장 뒤에는 수정하지 않는다. */
export interface ComparisonRepository {
  insert(comparison: StoredComparison, runs: readonly StoredComparisonRun[]): Promise<void>
  findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<{
    readonly comparison: StoredComparison
    readonly runs: readonly StoredComparisonRun[]
  } | null>
  listByProject(
    organizationId: string,
    projectId: string,
    query: ComparisonListQuery,
  ): Promise<CursorPage<ComparisonSummaryRow>>
}
