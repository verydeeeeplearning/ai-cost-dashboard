/** 조직 조회는 요청 행위자와 조직을 함께 고정한다. */
export type CatalogReadContext =
  | { readonly kind: 'public' }
  | { readonly kind: 'organization'; readonly organizationId: string; readonly actorUserId: string }

/** 릴리스 원문과 별도로 DB에 기록한 공개 상태, 해시, 적재 시각이다. */
export interface CatalogMetadata {
  readonly releaseId: string
  readonly scope: 'public' | 'organization'
  readonly status: 'published'
  readonly contentHash: string
  readonly loadedAt: string
}

/** 공개 기준정보 API가 사용하는 DB 열의 조회 포트다. */
export interface CatalogMetadataReader {
  get(releaseId: string): Promise<CatalogMetadata>
}
