import type { ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type {
  CandidateIssue,
  CandidateKind,
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ChangeSetStatus } from '@/domain/platform/publication/change-set'
import type { CatalogChange } from '@/domain/platform/publication/catalog-changes'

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
  readonly changes: readonly CatalogChange[]
  /** 변경 세트 범위의 현재 발행 버전이다. 발행 창은 이 값으로 기반 버전과의 충돌을 미리 알린다. */
  readonly currentReleaseId: string | null
  readonly createdBy: string | null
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
  /** 등록한 커넥터로 수집 실행(I2)을 요청할 수 있는지 여부다. 파일 입력 출처는 false다. */
  readonly collectable: boolean
  readonly lastRun: {
    readonly id: string
    readonly status: IngestionRunRecord['status']
    /** 원문과 후보를 저장한 페이지 수다. 재개는 이 페이지 다음부터 수집한다. */
    readonly pageCount: number
    readonly recordCount: number
    /** 차단 문제가 있어 변경 세트에 넣을 수 없는 후보 수다. */
    readonly heldCount: number
    readonly lastErrorCode: string | null
    /** 재개(I5)를 요청할 수 있는지 여부다. */
    readonly resumable: boolean
    readonly finishedAt: string | null
  } | null
}

export interface IngestionCandidateDto {
  /** 구형 클라이언트 fixture는 생략할 수 있다. 실제 I4는 후보 종류를 반환한다. */
  readonly kind?: CandidateKind
  readonly id: string
  readonly logicalKey: string
  readonly rowLocation: string
  readonly state: 'pending' | 'included' | 'rejected'
  readonly issues: readonly CandidateIssue[]
  readonly payload: Readonly<Record<string, unknown>>
  readonly evidenceId: string
}

export interface IngestionRunDetailDto {
  readonly pipelineExecution?: import('@/domain/reference-data/published-data-manifest').PipelineExecution
  readonly id: string
  readonly sourceId: string
  readonly scope: ReferenceScope
  readonly trigger: IngestionRunRecord['trigger']
  readonly status: IngestionRunRecord['status']
  readonly pageCount: number
  readonly recordCount: number
  readonly lastErrorCode: string | null
  readonly createdAt: string
  readonly finishedAt: string | null
  readonly candidates: readonly IngestionCandidateDto[]
}
