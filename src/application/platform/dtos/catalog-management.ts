import type { ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type {
  CandidateIssue,
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ChangeSetStatus } from '@/domain/platform/publication/change-set'
import type { PriceChange } from '@/domain/platform/publication/price-changes'

/* 가격 관리 화면(/settings/data)과 가격 관리 API(P4·P6·P19, I1·I4)가 주고받는 자료다. */

export interface ChangeSetSummaryDto {
  readonly id: string
  readonly scope: ReferenceScope
  readonly status: ChangeSetStatus
  readonly baseReleaseId: string
  readonly note: string | null
  readonly revisionNumber: number
  readonly changeCount: number
  readonly validated: boolean
  readonly blockingCount: number | null
  readonly warningCount: number | null
  readonly updatedAt: string
}

export interface ChangeSetDetailDto extends ChangeSetDto {
  readonly changes: readonly PriceChange[]
  /** 변경 세트 범위의 현재 발행 버전이다. 발행 창은 이 값으로 기반 버전과의 충돌을 미리 알린다. */
  readonly currentReleaseId: string | null
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CatalogAuditEventDto {
  readonly id: number
  readonly action: string
  readonly targetId: string | null
  readonly actorUserId: string | null
  readonly occurredAt: string
  readonly details: Readonly<Record<string, unknown>>
}

export interface CursorPageDto<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

/** P4 목록이다. 공개 버전 목록(P1)처럼 범위의 현재 발행 버전을 함께 반환한다. 발행한 버전이 없으면 null이다. */
export interface ChangeSetPageDto extends CursorPageDto<ChangeSetSummaryDto> {
  readonly currentReleaseId: string | null
}

export interface IngestionSourceDto {
  readonly id: string
  readonly kind: CatalogSourceRecord['kind']
  readonly scope: ReferenceScope
  readonly connectorType: string
  readonly parserVersion: string
  readonly enabled: boolean
  /** 등급 A 변경의 자동 발행 허용이다. 기본값은 false다. */
  readonly autoPublish: boolean
  readonly lastRun: {
    readonly id: string
    readonly status: IngestionRunRecord['status']
    readonly recordCount: number
    readonly finishedAt: string | null
  } | null
}

export interface IngestionCandidateDto {
  readonly id: string
  readonly logicalKey: string
  readonly rowLocation: string
  readonly state: 'pending' | 'included' | 'rejected'
  readonly issues: readonly CandidateIssue[]
  readonly payload: Readonly<Record<string, unknown>>
  readonly evidenceId: string
}

export interface IngestionRunDetailDto {
  readonly id: string
  readonly sourceId: string
  readonly scope: ReferenceScope
  readonly trigger: IngestionRunRecord['trigger']
  readonly status: IngestionRunRecord['status']
  readonly recordCount: number
  readonly lastErrorCode: string | null
  readonly createdAt: string
  readonly finishedAt: string | null
  readonly candidates: readonly IngestionCandidateDto[]
}
