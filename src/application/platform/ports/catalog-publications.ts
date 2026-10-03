import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import type { CursorPage } from './project-repositories'

export interface PublishedReleaseSummary {
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly basePublicReleaseId: string | null
  /** 조직 계약의 정책이다. 공개 버전은 null이다. */
  readonly contractPolicy: 'contract_required' | 'contract_then_public' | null
  readonly title: string
  readonly publishedAt: string
  readonly verification: 'unverified' | 'verified'
  readonly contentHash: string
  readonly isCurrent: boolean
  readonly withdrawal: {
    readonly reason: string
    readonly withdrawnAt: string
    readonly replacementReleaseId: string
  } | null
}

export interface PublishedCatalogPage extends CursorPage<PublishedReleaseSummary> {
  readonly currentReleaseId: string | null
}
export interface CatalogListQuery {
  readonly limit: number
  readonly includeWithdrawn: boolean
  readonly cursor?: string
}
export interface ReleaseData {
  readonly modelRevisions?: readonly {
    readonly modelId: string
    readonly modelRevisionId: string
  }[]
  readonly modelAliases?: readonly { readonly modelId: string; readonly providerModelId: string }[]
  readonly releaseDocument: unknown
  readonly modelCatalogDocument: unknown
  readonly manifest: Readonly<Record<string, unknown>>
  readonly contentHashes: {
    readonly release: string
    readonly catalog: string
    readonly manifest: string
    /** 검증한 고정 대응 목록의 해시다. 기존 발행 원문은 바꾸지 않는다. */
    readonly modelAliases?: string
    readonly modelRevisions?: string
  }
}

/** 범위에 바인딩한 발행 자료의 읽기 포트다. */
export interface CatalogPublicationReader {
  list(query: CatalogListQuery): Promise<PublishedCatalogPage>
  readData(releaseId: string): Promise<ReleaseData>
  readPriceObservations?(releaseId: string): Promise<PublishedPriceObservationData>
}
