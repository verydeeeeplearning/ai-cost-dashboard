import type { ScenarioInput } from './scenario-input'

/** 문맥 막대에서 선택할 수 있는 기준정보 버전이다. */
export interface ReferenceVersionDto {
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
  readonly withdrawn: boolean
  /** 철회한 버전의 대체 버전 ID다. 철회하지 않은 버전은 null이다. */
  readonly replacementReleaseId: string | null
}

export interface ReferenceVersionsDto {
  /** 새 견적이 사용하는 현재 버전이다. 기존 시나리오의 버전은 이 값으로 자동 변경하지 않는다. */
  readonly defaultReleaseId: string
  readonly versions: readonly ReferenceVersionDto[]
}

/**
 * 버전 변경 결과다. kept는 입력을 유지하고 버전 ID만 바꾼 시나리오이고, reset_required는 새 버전에 없는 항목이 있어
 * 새 버전의 기본값으로 만든 시나리오다. 화면은 reset_required를 사용자 확인 없이 적용하지 않는다.
 */
export interface ReferenceVersionChangeDto {
  readonly kind: 'kept' | 'reset_required'
  readonly scenario: ScenarioInput
  /** 공개 버전을 바꾸면서 계약 가격 선택을 해제했는지 여부다. */
  readonly contractCleared: boolean
  /** 새 버전에서 검사를 통과하지 못한 입력의 필드 경로다. kept이면 비어 있다. */
  readonly issues: readonly string[]
}
