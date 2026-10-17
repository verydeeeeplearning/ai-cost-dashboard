import { COST_AGGREGATE_REASON } from './reason-codes'

/** 값을 산정하지 못한 사유와 누락된 입력 필드다. */
export interface MissingReason {
  readonly reasonCode: string
  readonly missingFields: readonly string[]
}

/**
 * 여러 미산정 사유를 하나로 합친다. 사유가 하나이면 그 사유를 유지하고, 사유가 여러 개이면
 * INCOMPLETE_COMPONENTS를 사용한다. 누락 필드는 입력 순서대로 중복 없이 합친다.
 */
export function mergeMissingReasons(reasons: readonly MissingReason[]): MissingReason {
  const reasonCodes = [...new Set(reasons.map((reason) => reason.reasonCode))]
  const [onlyReasonCode] = reasonCodes
  const merged: MissingReason = {
    reasonCode:
      reasonCodes.length === 1 && onlyReasonCode !== undefined
        ? onlyReasonCode
        : COST_AGGREGATE_REASON.incompleteComponents,
    missingFields: Object.freeze([...new Set(reasons.flatMap((reason) => reason.missingFields))]),
  }
  return Object.freeze(merged)
}
