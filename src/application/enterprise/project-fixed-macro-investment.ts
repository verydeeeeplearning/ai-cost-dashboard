import { tcaCostDto } from '@/application/tca/evaluate-tca'
import { cashEventsInPeriod } from '@/domain/enterprise/contract-cash-schedule'
import {
  evaluateMacroInvestment,
  type MacroDiscountReference,
} from '@/domain/enterprise/decision-macro-reference'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'

/** 고정 입력의 미확인 범위를 보존하고 기존 현금흐름 엔진만 호출합니다. */
export function projectFixedMacroInvestment(
  input: InvestmentCashFlowInput,
  reference: MacroDiscountReference,
) {
  let reasonCode: string | null = null
  if (cashEventsInPeriod(input, input.reviewPeriod, input.currency, input.flows).length === 0)
    reasonCode = 'FIXED_CASH_FLOW_NOT_READY'
  else if (!input.operatingCostsIncluded) reasonCode = 'OPERATING_CASH_SCOPE_UNCONFIRMED'
  else if (input.policy.kind !== 'dated_effective_annual')
    reasonCode = 'ANNUAL_MACRO_POLICY_REQUIRED'
  else if (
    input.currency !== reference.currency ||
    input.cashBasis !== reference.rateBasis ||
    input.rateBasis !== reference.rateBasis
  )
    reasonCode = 'MACRO_DISCOUNT_BASIS_MISMATCH'
  else if (
    input.policy.rate !== null &&
    (reference.rate === null ||
      !Decimal.parse(input.policy.rate).equals(Decimal.parse(reference.rate)))
  )
    reasonCode = 'FIXED_DISCOUNT_POLICY_CONFLICT'
  if (reasonCode)
    return {
      npv: tcaCostDto(unknownCost(reasonCode, ['fixedCashFlow', 'adoptedMacroPolicy'])),
      cashFlowReady: false,
      reasonCode,
    }
  const result = evaluateMacroInvestment(input, reference, 'year')
  const npv = tcaCostDto(result.result.npv)
  return { npv, cashFlowReady: true, reasonCode: npv.status === 'unknown' ? npv.reasonCode : null }
}
