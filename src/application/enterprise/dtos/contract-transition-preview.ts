import type { Money } from '@/domain/value-objects/money'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { evaluateContractTransitionTimeline } from '@/domain/enterprise/contract-transition-timeline'
import { investmentToJson } from './investment-json'
export type ContractTransitionWire<T> = T extends Money
  ? { readonly amount: string; readonly currency: string }
  : T extends Decimal
    ? string
    : T extends readonly (infer V)[]
      ? readonly ContractTransitionWire<V>[]
      : T extends object
        ? { readonly [K in keyof T]: ContractTransitionWire<T[K]> }
        : T
export type ContractTransitionPreviewResult = ContractTransitionWire<
  ReturnType<typeof evaluateContractTransitionTimeline>
>
/** 현재 금액을 브라우저에서 재계산하지 않고 서버의 같은 고정 preview packet을 직렬화한다. */
export function contractTransitionResultDto(
  value: ReturnType<typeof evaluateContractTransitionTimeline>,
): ContractTransitionPreviewResult {
  return investmentToJson(value) as ContractTransitionPreviewResult
}
