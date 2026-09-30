/** 시스템 승인이 대신 확인할 수 있는 경고다. 나머지 경고는 사람이 확인해야 하므로 자동 발행하지 않는다. */
export const AUTO_ACKNOWLEDGED_WARNINGS: readonly string[] = Object.freeze(['IMPACT_INCOMPLETE'])

export type AutoPublishRefusal =
  | 'ORGANIZATION_SCOPE'
  | 'BLOCKING_ISSUES'
  | 'NOT_CLASSIFIED'
  | 'SOURCE_NOT_ALLOWED'
  | 'MANUAL_CHANGE'
  | 'NOT_ALL_GRADE_A'
  | 'WARNING_REQUIRES_REVIEW'

export interface AutoPublishCheck {
  readonly scopeKind: 'public' | 'organization'
  readonly blockingCount: number
  /** 변경 등급 분류다. 분류하지 않은 검증 결과이면 null이다. */
  readonly classification: { readonly automatic: boolean } | null
  /** 모든 변경이 수집 후보에서 왔고, 사유를 적은 수동 보정이나 삭제가 없다. */
  readonly everyChangeFromCandidate: boolean
  /** 변경 세트의 후보를 만든 출처다. */
  readonly sources: readonly { readonly enabled: boolean; readonly autoPublish: boolean }[]
  readonly warningCodes: readonly string[]
}

export type AutoPublishDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: AutoPublishRefusal }

/**
 * 자동 발행 여부를 정한다(2D 단계 5, E1). 공개 범위이고, 차단 문제가 없으며, 모든 변경이 자동 발행을 허용한 사용 중
 * 출처의 후보이고, 모든 변경이 등급 A이며, 사람이 확인해야 하는 경고가 없을 때만 발행한다. 조직 범위 가격은 등급과
 * 관계없이 자동 발행하지 않는다.
 */
export function decideAutoPublish(check: AutoPublishCheck): AutoPublishDecision {
  const refuse = (reason: AutoPublishRefusal): AutoPublishDecision => ({ allowed: false, reason })
  if (check.scopeKind !== 'public') return refuse('ORGANIZATION_SCOPE')
  if (check.blockingCount > 0) return refuse('BLOCKING_ISSUES')
  if (check.classification === null) return refuse('NOT_CLASSIFIED')
  if (
    check.sources.length === 0 ||
    check.sources.some((source) => !source.enabled || !source.autoPublish)
  )
    return refuse('SOURCE_NOT_ALLOWED')
  if (!check.everyChangeFromCandidate) return refuse('MANUAL_CHANGE')
  if (!check.classification.automatic) return refuse('NOT_ALL_GRADE_A')
  if (check.warningCodes.some((code) => !AUTO_ACKNOWLEDGED_WARNINGS.includes(code)))
    return refuse('WARNING_REQUIRES_REVIEW')
  return { allowed: true }
}
