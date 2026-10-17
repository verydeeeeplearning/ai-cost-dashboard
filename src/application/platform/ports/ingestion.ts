import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ProviderModelMapping } from '@/domain/platform/catalog/model-mapping'
import type { CatalogReadContext } from './catalog-metadata'

export interface PublishedModelMapping extends ProviderModelMapping {
  readonly aliasId: string
  readonly modelRevisionId: string
}

/** 수집 실행의 시작 방식이다. manual_import는 가격 관리자가 올린 파일이다. */
export type IngestionTrigger = 'manual_import' | 'manual' | 'schedule' | 'resume'
export type IngestionRunStatus = 'pending' | 'running' | 'completed' | 'partial' | 'failed'
export type CandidateKind =
  'model' | 'model_performance' | 'price' | 'infrastructure' | 'throughput' | 'fx'
export type CandidateState = 'pending' | 'included' | 'rejected'

/** 등록한 출처다. 비밀 값과 임의 요청 주소는 없다. */
export interface CatalogSourceRecord {
  readonly modelMappingAliasIds?: readonly string[] | null
  readonly id: string
  readonly kind:
    'model' | 'model_performance' | 'price' | 'throughput' | 'fx' | 'billing_api' | 'billing_csv'
  readonly scope: ReferenceScope
  readonly connectorType: string
  readonly parserVersion: string
  readonly enabled: boolean
  /** 등급 A 변경의 자동 발행 허용이다(2D 단계 5). 기본값은 false다. */
  readonly autoPublish: boolean
}

/** 출처 목록의 행이다. 마지막 실행이 없으면 lastRun이 null이다. */
export interface CatalogSourceSummary extends CatalogSourceRecord {
  readonly lastRun: {
    readonly id: string
    readonly status: IngestionRunStatus
    readonly pageCount: number
    readonly recordCount: number
    /** 차단 문제가 있어 변경 세트에 넣을 수 없는 후보 수다. */
    readonly heldCount: number
    readonly lastErrorCode: string | null
    readonly finishedAt: Date | null
  } | null
}

export interface IngestionRunRecord {
  readonly attemptCount?: number
  readonly modelMappingAliasIds?: readonly string[] | null
  readonly cursor?: string | null
  /** 실행을 만들 때 고정한 대응 릴리스다. 없으면 현재 대응으로 자동 대체하지 않는다. */
  readonly modelMappingReleaseId?: string | null
  readonly id: string
  readonly sourceId: string
  readonly scope: ReferenceScope
  readonly trigger: IngestionTrigger
  readonly dedupKey: string
  readonly parserVersion: string
  readonly status: IngestionRunStatus
  readonly pageCount: number
  readonly recordCount: number
  readonly lastErrorCode: string | null
  readonly requestId: string
  readonly createdBy: string | null
  readonly createdAt: Date
  readonly finishedAt: Date | null
}

/** 실행의 진행 위치다. cursor는 다음에 조회할 페이지의 커서이며, 첫 페이지 전과 마지막 페이지 뒤에는 null이다. */
export interface RunCheckpoint {
  readonly cursor: string | null
  readonly pageCount: number
  readonly recordCount: number
}

/** 실행을 진행할 권리다. 만료 시각이 지나면 다른 요청이 같은 실행을 마지막 확정 페이지부터 재개할 수 있다. */
export interface RunLease {
  readonly token: string
  readonly until: Date
}

/** 원문 근거의 메타데이터다. 원문 바이트는 포함하지 않는다. */
export interface EvidenceRecord {
  readonly safeResponseMetadata?: Readonly<Record<string, string | number>>
  readonly id: string
  readonly sourceId: string
  readonly runId: string
  readonly scope: ReferenceScope
  readonly sourceUrl: string
  readonly pageIndex: number
  readonly rawHash: string
  readonly byteLength: number
  readonly contentType:
    'text/csv' | 'application/json' | 'text/plain' | 'text/html' | 'application/zip'
  readonly observedAt: Date
  readonly parserVersion: string
}

export interface NewEvidence extends EvidenceRecord {
  readonly bytes: Uint8Array
  readonly safeResponseMetadata: Readonly<Record<string, string | number>>
}

/** 행 하나의 보류 사유다. blocking은 발행을 막고, warning은 승인할 때 확인한다. */
export interface CandidateIssue {
  readonly code: string
  readonly severity: 'blocking' | 'warning'
  readonly field?: string
}

export interface CandidateRecord {
  readonly id: string
  readonly sourceId: string
  readonly runId: string
  readonly evidenceId: string
  readonly scope: ReferenceScope
  readonly kind: CandidateKind
  readonly logicalKey: string
  readonly contentHash: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly issues: readonly CandidateIssue[]
  readonly rowLocation: string
  readonly state: CandidateState
}

/** 수집 실행, 원문 근거, 후보를 저장한다. 원문과 후보는 수정하지 않고, 실행 진행 상태와 후보 상태만 바꾼다. */
export interface IngestionRepository {
  /** 지정 발행에 포함된 승인 대응만 읽는다. 과거 실행에 최신 대응을 소급하지 않는다. */
  modelMappings(
    sourceId: string,
    releaseId: string | null,
    context: CatalogReadContext,
    aliasIds?: readonly string[] | null,
  ): Promise<readonly PublishedModelMapping[]>
  /** 예약한 조직 AA 실행에 고정된 대응만 읽는다. 사용자 조회와 가격 발행에 사용할 수 없다. */
  scheduledModelMappings(runId: string): Promise<readonly PublishedModelMapping[]>
  findSource(sourceId: string, forUpdate?: boolean): Promise<CatalogSourceRecord | null>
  setModelMappingAliasIds(sourceId: string, aliasIds: readonly string[]): Promise<void>
  /** 범위에 등록한 출처와 가장 최근 실행이다. */
  listSources(scope: ReferenceScope | 'scheduled'): Promise<readonly CatalogSourceSummary[]>
  findRunByDedupKey(dedupKey: string): Promise<IngestionRunRecord | null>
  findRun(runId: string, forUpdate?: boolean): Promise<IngestionRunRecord | null>
  /**
   * 범위의 끝나지 않은 실행을 오래된 순서로 반환한다. pending, partial, lease가 만료한 running 실행이며, 일일 수집이
   * 오늘 실행보다 먼저 재개한다.
   */
  listUnfinishedRuns(
    scope: ReferenceScope | 'scheduled',
    now: Date,
    limit: number,
  ): Promise<readonly IngestionRunRecord[]>
  insertRun(run: Omit<IngestionRunRecord, 'createdAt' | 'finishedAt'>): Promise<void>
  /**
   * 완료하지 않은 실행의 lease를 얻고 running으로 바꾼다. 다른 lease가 유효하면 얻지 못하고 null을 반환한다. 얻으면
   * 마지막 확정 체크포인트를 반환한다.
   */
  acquireLease(runId: string, lease: RunLease, now: Date): Promise<RunCheckpoint | null>
  /** 같은 lease가 유효하면 다음 체크포인트를 저장하고 lease를 연장한다. lease를 잃었으면 false다. */
  commitCheckpoint(
    runId: string,
    lease: RunLease,
    checkpoint: RunCheckpoint,
    now: Date,
  ): Promise<boolean>
  /** 실행을 종료하고 lease를 지운다. leaseToken을 주면 같은 lease를 가진 실행만 종료한다. 종료하지 못하면 false다. */
  finishRun(
    runId: string,
    result: {
      readonly status: Extract<IngestionRunStatus, 'completed' | 'partial' | 'failed'>
      readonly pageCount: number
      readonly recordCount: number
      readonly lastErrorCode: string | null
      readonly finishedAt: Date
      readonly leaseToken?: string
    },
  ): Promise<boolean>
  /** 같은 실행·페이지·원문 해시의 근거가 있으면 새로 저장하지 않고 기존 근거를 반환한다. */
  addEvidence(evidence: NewEvidence): Promise<EvidenceRecord>
  /** 같은 실행에 같은 종류·논리 키·내용의 후보가 있으면 새로 저장하지 않고 기존 후보를 반환한다. */
  addCandidates(
    candidates: readonly Omit<CandidateRecord, 'state'>[],
  ): Promise<readonly CandidateRecord[]>
  /** 실행의 후보를 행 번호의 숫자 순서로 반환하고, 같은 행은 논리 키 순서로 정렬한다. */
  listCandidates(runId: string): Promise<readonly CandidateRecord[]>
  /** 완료 페이지와 불변 원문의 메타데이터다. */
  listEvidence(runId: string): Promise<readonly EvidenceRecord[]>
  findCandidates(ids: readonly string[]): Promise<readonly CandidateRecord[]>
  /** 후보를 만든 출처다. 같은 출처는 한 번만 반환한다. */
  findCandidateSources(candidateIds: readonly string[]): Promise<readonly CatalogSourceRecord[]>
}
