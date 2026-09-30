import type {
  AggregatorId,
  AggregatorObservation,
} from '@/application/platform/catalog/cross-check-aggregators'

/**
 * 집계기의 공급업체별 가격을 읽는 포트다(2D 7-4). 결과는 교차 검증에만 사용하고, 발행 후보를 만들지 않는다. 응답
 * 구조가 다르면 SOURCE_STRUCTURE_CHANGED 오류로 거부한다.
 */
export interface AggregatorFeed {
  readonly aggregator: AggregatorId
  fetchObservations(): Promise<readonly AggregatorObservation[]>
}
