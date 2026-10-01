import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ContractPolicy } from './change-sets'
import type {
  ModelRegistration,
  ProviderMappingRegistration,
} from '@/domain/platform/publication/catalog-changes'

export interface PublishedModelRevision {
  readonly id: string
  readonly scope: ReferenceScope
  readonly logicalKey: string
  readonly model: ModelRegistration
  readonly contentHash: string
  readonly evidenceIds: readonly string[]
}
export interface PublishedModelAlias extends ProviderMappingRegistration {
  readonly id: string
  /** 대응 자체의 범위는 원문 출처의 범위다. */
  readonly scope: ReferenceScope
  readonly modelRevisionId: string
  readonly contentHash: string
}
export interface ModelIdentityReferences {
  readonly models: readonly PublishedModelRevision[]
  readonly aliases: readonly PublishedModelAlias[]
}

/** 가격 개정과 릴리스를 저장한 주체다. 사용자이거나 등급 A 변경의 자동 발행 정책이다(2D 단계 5). */
export type PublisherRef =
  | { readonly kind: 'user'; readonly userId: string }
  | { readonly kind: 'system'; readonly source: 'auto_publish_policy' }

/** 범위의 현재 포인터다. generation은 포인터를 옮길 때마다 1 증가한다. */
export interface ReleaseHead {
  readonly currentReleaseId: string
  readonly generation: number
}

/** 발행 릴리스의 요약이다. */
export interface PublishedReleaseRecord {
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly changeSetRevisionId: string | null
  readonly publishedAt: Date
}

export interface NewPublishedRelease {
  readonly modelIdentity?: ModelIdentityReferences
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly title: string
  readonly currency: string
  readonly priceAsOf: string
  readonly verification: 'unverified' | 'verified'
  readonly releaseDocument: unknown
  readonly releaseHash: string
  readonly modelCatalogDocument: unknown
  readonly catalogHash: string
  readonly basePublicReleaseId: string | null
  readonly contractPolicy: ContractPolicy | null
  readonly changeSetRevisionId: string
  readonly approvalId: string
  /** 발행 항목 전체다. 새 가격 개정과 기반에서 이어받은 항목을 모두 포함한다. */
  readonly items: readonly { readonly revisionId: string; readonly logicalKey: string }[]
  readonly publishedBy: PublisherRef
  readonly publishedAt: Date
}

/**
 * 가격 발행의 쓰기 포트다. 항목 개정·릴리스·모델 목록·manifest·항목·포인터·철회를 같은 트랜잭션에서 저장한다. 저장한
 * 릴리스와 항목은 바꾸거나 삭제하지 않는다.
 */
export interface CatalogPublicationWriter {
  releaseModelIdentities(releaseId: string): Promise<ModelIdentityReferences>
  findModelRevision(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null>
  findModelAlias(
    mapping: ProviderMappingRegistration,
    modelRevisionId: string,
  ): Promise<PublishedModelAlias | null>
  insertModelRevision(
    model: PublishedModelRevision,
    createdBy: string,
    createdAt: Date,
  ): Promise<void>
  insertModelAlias(alias: PublishedModelAlias, approvedBy: string, approvedAt: Date): Promise<void>
  /** 범위의 현재 포인터를 잠그고 읽는다. 아직 없으면 null이다. */
  lockHead(scope: ReferenceScope): Promise<ReleaseHead | null>
  /** 같은 범위·논리 키·내용의 가격 개정이 있으면 그 ID를 반환한다. */
  findPriceRevision(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null>
  /** 가격 개정과 원문 근거 연결을 저장한다. */
  insertPriceRevision(
    revision: PriceRevision,
    createdBy: PublisherRef,
    createdAt: Date,
  ): Promise<void>
  /** 같은 범위·논리 키·내용의 성능 곡선 개정이 있으면 그 ID를 반환한다(2C 5-5). */
  findThroughputRevision(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<string | null>
  /** 성능 곡선 개정과 원문 근거 연결을 저장한다. */
  insertThroughputRevision(
    revision: ThroughputRevision,
    createdBy: PublisherRef,
    createdAt: Date,
  ): Promise<void>
  /** 릴리스·모델 목록·manifest·항목을 저장한다. manifest 해시는 DB의 정규 JSON 함수로 계산한다. */
  insertRelease(release: NewPublishedRelease): Promise<void>
  /** 포인터를 옮긴다. 포인터가 없으면 generation 1로 만든다. */
  moveHead(
    scope: ReferenceScope,
    releaseId: string,
    previous: ReleaseHead | null,
    /** 시스템 정책이 옮기면 null이다. */
    updatedBy: string | null,
    updatedAt: Date,
  ): Promise<void>
  /** 발행에 포함한 후보를 included로 바꾼다. */
  includeCandidates(candidateIds: readonly string[]): Promise<void>
  /** 변경 개정을 발행한 릴리스다. 다시 보낸 발행 요청에 같은 결과를 반환할 때 사용한다. */
  findReleaseByRevision(changeSetRevisionId: string): Promise<PublishedReleaseRecord | null>
  findPublishedRelease(releaseId: string): Promise<PublishedReleaseRecord | null>
  isWithdrawn(releaseId: string): Promise<boolean>
  insertWithdrawal(withdrawal: {
    readonly id: string
    readonly releaseId: string
    readonly scope: ReferenceScope
    readonly replacementReleaseId: string
    readonly reason: string
    readonly withdrawnBy: string
    readonly withdrawnAt: Date
    readonly requestId: string
  }): Promise<void>
  /**
   * 릴리스 항목 중 가격·성능 곡선이 아닌 항목(예: bootstrap 호환 항목)이다. 다음 버전이 그대로 이어받는다. 성능 곡선은
   * 변경을 적용해야 하므로 releaseThroughput으로 따로 읽는다.
   */
  releaseOtherItems(
    releaseId: string,
  ): Promise<readonly { readonly revisionId: string; readonly logicalKey: string }[]>
}
