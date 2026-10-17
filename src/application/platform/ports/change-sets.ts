import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ChangeSetStatus } from '@/domain/platform/publication/change-set'
import type {
  ThroughputChangeItem,
  ThroughputRevision,
} from '@/domain/platform/benchmarks/throughput-revision'
import type { CatalogChange } from '@/domain/platform/publication/catalog-changes'
import type { PriceValidation } from '@/domain/platform/publication/price-changes'
import type {
  ChangeClassification,
  ChangeDetectionPolicy,
  ChangeGrade,
} from '@/domain/policies/change-classification'

export type ContractPolicy = 'contract_required' | 'contract_then_public'

/** 변경 세트 헤더다. 현재 개정, 상태, 갱신 시각만 바뀐다. */
export interface ChangeSetRecord {
  readonly id: string
  readonly scope: ReferenceScope
  readonly baseReleaseId: string
  readonly basePublicReleaseId: string | null
  readonly inheritedContractReleaseId: string | null
  readonly contractPolicy: ContractPolicy | null
  readonly currentRevisionId: string | null
  readonly status: ChangeSetStatus
  readonly note: string | null
  readonly createdBy: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** 변경 세트의 변경 등급 분류 결과다. automatic은 차단 문제가 없고, 기록 외 모든 항목이 A일 때만 true다. */
export interface CandidateClassification {
  readonly policy: ChangeDetectionPolicy
  readonly items: readonly (ChangeClassification & { readonly logicalKey: string })[]
  readonly counts: Readonly<Record<ChangeGrade, number>>
  readonly automatic: boolean
}

/** 저장한 검증 결과다. 검증한 내용 해시와 기반·현재 릴리스를 함께 기록해, 제출할 때 오래된 검증을 구분한다. */
export interface StoredValidation extends PriceValidation {
  readonly contentHash: string
  readonly baseReleaseId: string
  readonly headReleaseId: string | null
  readonly valuationDate: string
  readonly blockingCount: number
  readonly warningCount: number
  /** 차단 문제가 있으면 컴파일을 건너뛴다(skipped). */
  readonly compile:
    | { readonly status: 'passed' | 'skipped' }
    | { readonly status: 'failed'; readonly detail: string }
  /** 변경 등급 분류다(2D 단계 5). 단계 5 이전에 저장한 검증 결과에는 없다. */
  readonly classification?: CandidateClassification
  /** 성능 곡선 변경의 요약이다(2C 5-5). 이전에 저장한 검증 결과에는 없다. */
  readonly throughputItems?: readonly ThroughputChangeItem[]
}

/** 대표 시나리오의 변경 전후 금액이다. 계산에 반영하지 못한 변경 항목이 있으면 complete가 false다. */
export interface ImpactSummary {
  readonly complete: boolean
  readonly scenarios: readonly {
    readonly id: string
    readonly label: string
    readonly currency: string
    readonly before: string | null
    readonly after: string | null
  }[]
  readonly uncoveredLogicalKeys: readonly string[]
}

export interface ChangeSetRevisionRecord {
  readonly id: string
  readonly changeSetId: string
  readonly scope: ReferenceScope
  readonly revisionNumber: number
  readonly expectedParentId: string | null
  readonly changes: readonly CatalogChange[]
  readonly candidateIds: readonly string[]
  readonly contentHash: string
  readonly validation: StoredValidation | null
  readonly validationHash: string | null
  readonly impactSummary: ImpactSummary | null
  readonly createdBy: string | null
  readonly createdAt: Date
}

/** 승인이다. 승인한 개정과 내용·검증 해시, 확인한 경고를 기록하고 바꾸지 않는다. */
export interface ApprovalRecord {
  readonly id: string
  readonly changeSetRevisionId: string
  readonly scope: ReferenceScope
  /** 사용자 승인이면 사용자 ID이고, 시스템 정책의 승인이면 null이다. */
  readonly approverId: string | null
  /** 시스템 정책의 승인이면 정책 이름이다(2D 단계 5). */
  readonly approverSource: 'auto_publish_policy' | null
  readonly contentHash: string
  readonly validationHash: string
  readonly acknowledgedWarnings: readonly string[]
  readonly comment: string | null
  readonly createdAt: Date
}

/** 발행한 릴리스의 범위와 계약 정보다. */
export interface ReleaseScopeRecord {
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly basePublicReleaseId: string | null
  readonly contractPolicy: ContractPolicy | null
  readonly withdrawn: boolean
}

/** 변경 세트 목록의 행이다. 검증하지 않은 현재 개정은 차단·경고 수가 null이다. */
export interface ChangeSetSummaryRecord {
  readonly header: ChangeSetRecord
  readonly revisionNumber: number
  readonly changeCount: number
  readonly blockingCount: number | null
  readonly warningCount: number | null
}

/** 변경 세트와 개정을 저장한다. 개정은 추가만 하고, 헤더는 현재 개정·상태·갱신 시각만 바꾼다. */
export interface ChangeSetRepository {
  insertChangeSet(header: Omit<ChangeSetRecord, 'currentRevisionId' | 'updatedAt'>): Promise<void>
  /** 개정과 후보 연결 행을 함께 저장한다. */
  insertRevision(revision: ChangeSetRevisionRecord): Promise<void>
  updateHeader(
    id: string,
    header: {
      readonly currentRevisionId: string
      readonly status: ChangeSetStatus
      readonly updatedAt: Date
    },
  ): Promise<void>
  /** forUpdate이면 같은 변경 세트를 바꾸는 다른 트랜잭션을 기다린다. */
  findChangeSet(
    id: string,
    options?: { readonly forUpdate?: boolean },
  ): Promise<ChangeSetRecord | null>
  findRevision(id: string): Promise<ChangeSetRevisionRecord | null>
  /** 범위의 변경 세트를 최근 갱신 순서로 반환한다. cursor 이후의 행만 읽는다. */
  listChangeSets(
    scope: ReferenceScope,
    query: {
      readonly status?: ChangeSetStatus
      readonly limit: number
      readonly cursor?: { readonly updatedAt: Date; readonly id: string }
    },
  ): Promise<readonly ChangeSetSummaryRecord[]>
  findRelease(releaseId: string): Promise<ReleaseScopeRecord | null>
  insertApproval(approval: ApprovalRecord): Promise<void>
  /** 개정의 승인이다. 같은 개정·해시의 승인은 1개다. */
  findApproval(revisionId: string): Promise<ApprovalRecord | null>
  /** 범위의 현재 릴리스 ID다. 아직 발행하지 않았으면 null이다. */
  currentReleaseId(scope: ReferenceScope): Promise<string | null>
  /** 릴리스 항목 중 가격 개정이다. 논리 키 순서로 반환한다. */
  releasePrices(releaseId: string): Promise<readonly PriceRevision[]>
  /** 릴리스 항목 중 성능 곡선 개정이다(2C 5-5). 논리 키 순서로 반환한다. */
  releaseThroughput(releaseId: string): Promise<readonly ThroughputRevision[]>
}
