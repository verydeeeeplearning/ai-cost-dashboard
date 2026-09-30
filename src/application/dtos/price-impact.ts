import type { CostValueDto } from './common'

/**
 * 새 가격 버전으로 바꿨을 때의 결론 영향이다. 사용 중인 대안이 새 버전에 없으면 입력을 다시 만들어야 하므로 비교하지
 * 않고(comparable=false), 변경 뒤 금액과 결론 변경 여부는 null이다.
 */
export interface PriceImpactDto {
  readonly targetReleaseId: string
  readonly changedOptionIds: readonly string[]
  readonly discontinuedOptionIds: readonly string[]
  readonly comparable: boolean
  /** 선택 조합의 기간 누적 필요 예산이다. */
  readonly before: CostValueDto
  readonly after: CostValueDto | null
  /** 결정 질문별 결론 상태나 권장 조합이 달라졌는지 여부다. */
  readonly conclusionChanged: boolean | null
}
