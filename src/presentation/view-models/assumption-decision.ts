import type { AssumptionDto } from '@/application/dtos/decision-summary'

/** 가정이 결론에 주는 영향이다. 결론이 바뀌는 경우, 유지되는 경우, 우열을 판단할 수 없는 경우로 구분한다. */
export type AssumptionDecision = 'changes' | 'keeps' | 'undetermined'

/**
 * 낮음이나 높음 값에서 선택 조합과 기준안의 우열이 기준 값과 달라지면 결론이 바뀐다. 반면 우열이 달라지지 않더라도
 * 기준 값에서 선택 조합이나 기준안 금액을 산정하지 못했다면 세 값 모두 우열을 판단할 수 없으므로, 결론이 유지된다고
 * 표시하지 않는다.
 */
export function assumptionDecisionOf(assumption: {
  readonly changesDecision: boolean
  readonly base: Pick<AssumptionDto['base'], 'preferred'>
}): AssumptionDecision {
  if (assumption.changesDecision) {
    return 'changes'
  }
  return assumption.base.preferred === 'undetermined' ? 'undetermined' : 'keeps'
}
