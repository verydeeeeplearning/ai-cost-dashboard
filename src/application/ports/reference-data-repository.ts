import type {
  ReferenceRelease,
  ReleaseSummary,
} from '@/application/reference-data/reference-release'

/** 기준정보 릴리스를 조회한다. 조회한 릴리스는 변경하지 않는다. */
export interface ReferenceDataRepository {
  /** 릴리스가 없으면 RELEASE_NOT_FOUND, 형식이 잘못되었으면 REFERENCE_DATA_INVALID 오류로 거부한다. */
  getRelease(releaseId: string): Promise<ReferenceRelease>
  listReleases(): Promise<readonly ReleaseSummary[]>
  /** 새 시나리오에 사용하는 기본 릴리스 ID다. */
  getDefaultReleaseId(): Promise<string>
}
