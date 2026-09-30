import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { CatalogMetadataReader, CatalogReadContext } from './catalog-metadata'

/** 발행한 기준정보 버전의 범위, 계약 기반 버전과 정책, 철회 여부다. 원문은 포함하지 않는다. */
export interface PublishedReleaseReference {
  readonly releaseId: string
  readonly scope: 'public' | 'organization'
  readonly organizationId: string | null
  /** 조직 계약의 기반 공개 버전이다. 공개 버전은 null이다. */
  readonly basePublicReleaseId: string | null
  readonly contractPolicy: 'contract_required' | 'contract_then_public' | null
  readonly withdrawn: boolean
}

/** 저장한 fx 개정의 범위와 값이다(2C 6-2). rate는 1 from 통화당 to 통화 금액의 10진 문자열이다. */
export interface FxRevisionReference {
  readonly revisionId: string
  readonly scope: 'public' | 'organization'
  readonly organizationId: string | null
  readonly from: string
  readonly to: string
  readonly rate: string
  readonly asOf: string
  readonly provider: string
}

/**
 * 계산 참조의 해석에 필요한 조회와, 해석한 범위로 고정한 기준정보 저장소를 만든다. 조직 범위의 저장소는 요청 행위자의
 * 현재 활성 자격을 SQL에서 다시 확인한다.
 */
export interface ReleaseReferenceSources {
  /** 범위와 관계없이 발행 버전의 기록을 읽는다. 범위 권한은 호출하는 유스케이스가 확인한다. */
  describe(releaseId: string): Promise<PublishedReleaseReference | null>
  /** 범위와 관계없이 fx 개정을 읽는다. 없거나 fx가 아닌 개정은 null이다. 범위 권한은 호출하는 유스케이스가 확인한다. */
  fxRevision(revisionId: string): Promise<FxRevisionReference | null>
  referenceData(context: CatalogReadContext): ReferenceDataRepository
  catalogMetadata(context: CatalogReadContext): CatalogMetadataReader
}
