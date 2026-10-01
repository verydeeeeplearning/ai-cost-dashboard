import type { ThroughputChangeItem } from '@/domain/platform/benchmarks/throughput-revision'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ChangeSetStatus } from '@/domain/platform/publication/change-set'
import type {
  PriceChangeItem,
  PriceChangeValue,
  ValidationIssue,
} from '@/domain/platform/publication/price-changes'
import type {
  CandidateClassification,
  ContractPolicy,
  ImpactSummary,
} from '@/application/platform/ports/change-sets'
import type {
  ModelRegistration,
  ApiOptionRegistration,
} from '@/domain/platform/publication/catalog-changes'

/**
 * 변경 입력이다. 후보는 그대로 사용하거나 수동 보정값(override)과 사유로 고칠 수 있으며, 어느 경우든 후보의 원문
 * 근거를 유지한다. 근거 없는 수동 가격은 입력할 수 없다.
 */
export type ChangeInput =
  | {
      readonly kind: 'candidate'
      readonly candidateId: string
      readonly override?: Omit<PriceChangeValue, 'evidenceIds'>
      readonly reason?: string
    }
  | { readonly kind: 'remove'; readonly logicalKey: string; readonly reason: string }
  | {
      readonly kind: 'upsert_model'
      readonly candidateId: string
      readonly model: ModelRegistration
      readonly providerMappings?: readonly {
        readonly candidateId: string
        readonly providerModelId: string
        readonly channel: string
        readonly region: string | null
      }[]
      readonly reason?: string
    }
  | {
      readonly kind: 'upsert_api_option'
      readonly candidateId: string
      readonly option: ApiOptionRegistration
      readonly reason?: string
    }

export interface CreateChangeSetRequest {
  readonly scope: ReferenceScope
  readonly baseReleaseId: string
  /** 조직 계약에만 사용한다. */
  readonly contractPolicy?: ContractPolicy
  readonly inheritContractReleaseId?: string
  readonly note?: string
  readonly changes: readonly ChangeInput[]
}

export interface AppendChangeSetRevisionRequest {
  readonly changeSetId: string
  readonly expectedRevisionId: string
  readonly changes: readonly ChangeInput[]
}

export interface ApproveChangeSetRequest {
  readonly changeSetId: string
  readonly expectedRevisionId: string
  /** 승인자가 화면에서 본 개정의 내용 해시와 검증 해시다. */
  readonly contentHash: string
  readonly validationHash: string
  /** 확인한 경고의 식별자(코드:논리 키)다. */
  readonly acknowledgedWarnings: readonly string[]
  readonly comment?: string
}

export interface RejectChangeSetRequest {
  readonly changeSetId: string
  readonly expectedRevisionId: string
  readonly reason: string
}

export interface ChangeSetCommand {
  readonly changeSetId: string
  readonly expectedRevisionId: string
}

export interface ChangeSetRevisionDto {
  readonly id: string
  readonly revisionNumber: number
  readonly contentHash: string
  readonly changeCount: number
  readonly candidateCount: number
  readonly validation: {
    readonly validationHash: string
    readonly blockingCount: number
    readonly warningCount: number
    readonly issues: readonly ValidationIssue[]
    readonly items: readonly PriceChangeItem[]
    /** 성능 곡선 변경의 요약이다(2C 5-5). */
    readonly throughputItems: readonly ThroughputChangeItem[]
    readonly impact: ImpactSummary | null
    /** 변경 등급 분류다. 2D 단계 5 이전에 저장한 검증 결과이면 null이다. */
    readonly classification: CandidateClassification | null
  } | null
}

export interface ChangeSetDto {
  readonly id: string
  readonly scope: ReferenceScope
  readonly status: ChangeSetStatus
  readonly baseReleaseId: string
  readonly basePublicReleaseId: string | null
  readonly inheritedContractReleaseId: string | null
  readonly contractPolicy: ContractPolicy | null
  readonly note: string | null
  readonly revision: ChangeSetRevisionDto
  /** 현재 개정의 승인이다. 새 개정을 만들면 null이 되고, 이전 승인은 기록으로만 남는다. */
  readonly approval: {
    readonly id: string
    readonly approverId: string | null
    /** 시스템 정책이 승인했으면 정책 이름이다. */
    readonly approverSource: 'auto_publish_policy' | null
    readonly acknowledgedWarnings: readonly string[]
    readonly comment: string | null
    readonly approvedAt: string
  } | null
  /** 같은 내용의 요청이면 새 개정을 만들지 않고 true를 반환한다. */
  readonly unchanged: boolean
}
