import type { ModelCatalog } from '@/application/reference-data/model-catalog'

/** 기준정보 릴리스의 모델 목록을 읽는다. 모델 목록은 계산에 사용하지 않으므로 릴리스와 따로 읽는다. */
export interface ModelCatalogRepository {
  /**
   * 릴리스의 모델 목록이 없으면 RELEASE_NOT_FOUND, 형식이 잘못되었으면 REFERENCE_DATA_INVALID, 모델 목록 파일을
   * 불러오지 못하면 REFERENCE_DATA_UNAVAILABLE 오류로 거부한다.
   */
  getCatalog(releaseId: string): Promise<ModelCatalog>
}
