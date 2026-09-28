import type { ParsedReferenceRelease } from './reference-release-parser'

/** DB에 이미 저장한 두 원문의 해시와 기본 릴리스 표시다. */
export interface StoredReferenceRelease {
  readonly releaseId: string
  readonly scope: 'public' | 'organization'
  readonly releaseHash: string
  readonly catalogHash: string | null
  readonly isDefault: boolean
}

/** 검증을 마친 릴리스 원문과 DB 열이다. */
export interface NewReferenceRelease extends ParsedReferenceRelease {
  readonly content: unknown
  readonly contentHash: string
  readonly loadedBySource: string
}

/** 검증을 마친 모델 목록 원문과 DB 열이다. */
export interface NewModelCatalog {
  readonly releaseId: string
  readonly content: unknown
  readonly contentHash: string
}

/** 적재 유스케이스가 1개 DB 트랜잭션 안에서 사용하는 저장소다. */
export interface ReferenceReleaseTransaction {
  find(releaseId: string): Promise<StoredReferenceRelease | null>
  /** 동시에 다른 적재가 같은 ID를 추가했으면, false를 반환한다. */
  insert(release: NewReferenceRelease, catalog: NewModelCatalog): Promise<boolean>
  /** 현재 공개 포인터가 없을 때만 추가하며, 이미 존재하면 유지한다. */
  ensureInitialDefault(releaseId: string): Promise<boolean>
}

/** 릴리스·모델 목록과 누락한 초기 공개 포인터를 1개 트랜잭션에서 추가한다. */
export interface ReferenceReleaseStore {
  transaction<T>(work: (store: ReferenceReleaseTransaction) => Promise<T>): Promise<T>
}
