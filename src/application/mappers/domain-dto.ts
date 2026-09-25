import type { CostValueDto, EvidenceDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type { RatioValue } from '@/domain/services/baseline-comparison'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Evidence } from '@/domain/value-objects/evidence'
import type { Money } from '@/domain/value-objects/money'

export function toMoneyDto(money: Money): MoneyDto {
  return Object.freeze({ amount: money.amount.toString(), currency: money.currency })
}

export function toCostValueDto(cost: CostValue): CostValueDto {
  switch (cost.status) {
    case 'calculated':
      return Object.freeze({ status: 'calculated', value: toMoneyDto(cost.value) })
    case 'unknown':
      return Object.freeze({
        status: 'unknown',
        reasonCode: cost.reasonCode,
        missingFields: Object.freeze([...cost.missingFields]),
        ...(cost.knownPartial === undefined ? {} : { knownPartial: toMoneyDto(cost.knownPartial) }),
      })
    case 'not_applicable':
      return Object.freeze({ status: 'not_applicable', reasonCode: cost.reasonCode })
  }
}

export function toRatioDto(ratio: RatioValue): RatioDto {
  return ratio.status === 'calculated'
    ? Object.freeze({ status: 'calculated', value: ratio.value.toString() })
    : Object.freeze({ status: ratio.status, reasonCode: ratio.reasonCode })
}

export function toEvidenceDto(evidence: Evidence): EvidenceDto {
  return Object.freeze({
    formulaId: evidence.formulaId,
    inputs: Object.freeze(evidence.inputs.map((input) => Object.freeze({ ...input }))),
    assumptions: Object.freeze(evidence.assumptions.map((item) => Object.freeze({ ...item }))),
  })
}
