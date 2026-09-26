import { requireBetween, requirePositive } from '@/domain/shared/input-guards'
import { Decimal } from './decimal'

/** 응답 1건의 출력 토큰 수 상한이다. */
export const MAX_RESPONSE_OUTPUT_TOKENS = Decimal.fromInteger(100_000)

/** 응답 1건의 완료 시간 상한(초)이다. */
export const MAX_COMPLETION_SECONDS = Decimal.fromInteger(3_600)

export interface ResponseTargetProps {
  /** 응답 1건의 출력 토큰 수다. */
  readonly outputTokens: Decimal
  /** 응답 1건을 완료해야 하는 시간(초)이다. */
  readonly completionSeconds: Decimal
}

/**
 * 업무의 응답 속도 목표다. 응답 속도(사용자당 초당 토큰)는 출력 토큰 수 ÷ 완료 시간이다.
 * 처리량 측정값의 응답 속도와 같은 단위이며, 첫 토큰까지의 대기 시간은 따로 반영하지 않는다.
 */
export interface ResponseTarget extends ResponseTargetProps {
  readonly interactivity: Decimal
}

/** 응답 속도 목표를 만든다. 출력 토큰 수와 완료 시간은 0보다 크고 상한 이하여야 한다. */
export function createResponseTarget(props: ResponseTargetProps): ResponseTarget {
  const { outputTokens, completionSeconds } = props
  requirePositive(outputTokens, 'outputTokens')
  requireBetween(outputTokens, Decimal.ZERO, MAX_RESPONSE_OUTPUT_TOKENS, 'outputTokens')
  requirePositive(completionSeconds, 'completionSeconds')
  requireBetween(completionSeconds, Decimal.ZERO, MAX_COMPLETION_SECONDS, 'completionSeconds')
  const target: ResponseTarget = {
    outputTokens,
    completionSeconds,
    interactivity: outputTokens.dividedBy(completionSeconds),
  }
  return Object.freeze(target)
}
