import { InvalidInputError } from '@/domain/errors/domain-error'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  calculateChargeAmount,
  type ChargeAmountInput,
  type ChargeAmountResult,
  type ChargeUnit,
  type ChargeRationalFactor,
} from './charge-units'

/** 원문은 이 typed JSON의 canonical UTF-8 bytes로 수집한다. 자동 단위·환율 추론은 하지 않는다. */
export type ChargeConversionDocument = {
  readonly format: 'ai-cost-dashboard/charge-conversion'
  readonly version: 1
  readonly factor: ChargeRationalFactor
} & (
  | { readonly kind: 'unit'; readonly fromUnit: ChargeUnit; readonly toUnit: ChargeUnit }
  | { readonly kind: 'fx'; readonly fromCurrency: string; readonly toCurrency: string }
)
export interface ChargeConversionFact {
  readonly evidence: EnterpriseEvidenceRef
  readonly captureRevisionId: string
  readonly rawBytesHash: string
  readonly document: ChargeConversionDocument
}
export interface UnitChargeLine {
  readonly format: 'ai-cost-dashboard/unit-charge'
  readonly version: 1
  readonly input: ChargeAmountInput
  readonly calculation: ChargeAmountResult
  readonly conversionFacts: readonly ChargeConversionFact[]
}
function cost(value: CostValue): unknown {
  return value.status === 'calculated'
    ? {
        status: value.status,
        value: { amount: value.value.amount.toString(), currency: value.value.currency },
      }
    : value.status === 'unknown'
      ? {
          status: value.status,
          reasonCode: value.reasonCode,
          missingFields: value.missingFields,
          knownPartial:
            value.knownPartial === undefined
              ? undefined
              : {
                  amount: value.knownPartial.amount.toString(),
                  currency: value.knownPartial.currency,
                },
        }
      : value
}
function comparable(value: ChargeAmountResult): unknown {
  return {
    cost: cost(value.cost),
    exactAmount: value.exactAmount,
    rounding: value.rounding,
    appliedConversionPins: value.appliedConversionPins.map((p) => ({
      revisionId: p.revisionId,
      payloadHash: p.payloadHash,
      adopted: p.adopted,
    })),
  }
}
export function assertUnitChargeLine(value: UnitChargeLine, amount: CostValue): void {
  const fail = () =>
    new InvalidInputError(
      'unitCharge',
      '명시 단위 계산과 고정 변환 근거가 저장 금액과 일치해야 한다.',
    )
  if (
    value.format !== 'ai-cost-dashboard/unit-charge' ||
    value.version !== 1 ||
    (value.input.rate?.price !== null &&
      value.input.rate?.price !== undefined &&
      !(value.input.rate.price instanceof Money))
  )
    throw fail()
  const expected = calculateChargeAmount(value.input)
  if (
    JSON.stringify(comparable(expected)) !== JSON.stringify(comparable(value.calculation)) ||
    JSON.stringify(cost(expected.cost)) !== JSON.stringify(cost(amount))
  )
    throw fail()
  const conversions = [value.input.unitConversion, value.input.fxConversion].filter(
    (c) => c !== null,
  )
  if (conversions.length !== value.conversionFacts.length) throw fail()
  for (const [index, conversion] of conversions.entries()) {
    const fact = value.conversionFacts[index]!
    if (
      fact.evidence.revisionId !== conversion.evidence.revisionId ||
      (fact.document.kind === 'unit'
        ? value.input.unitConversion !== conversion
        : value.input.fxConversion !== conversion) ||
      JSON.stringify(fact.document.factor) !== JSON.stringify(conversion.factor)
    )
      throw fail()
    if (fact.document.kind === 'unit') {
      const c = value.input.unitConversion!
      if (
        JSON.stringify(fact.document.fromUnit) !== JSON.stringify(c.fromUnit) ||
        JSON.stringify(fact.document.toUnit) !== JSON.stringify(c.toUnit)
      )
        throw fail()
    } else {
      const c = value.input.fxConversion!
      if (
        fact.document.fromCurrency !== c.fromCurrency ||
        fact.document.toCurrency !== c.toCurrency
      )
        throw fail()
    }
  }
}
