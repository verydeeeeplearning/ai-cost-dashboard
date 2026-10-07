import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from '../dtos/context'
import type { AlternativeRevisionDto } from '../dtos/decisions'

export function enterpriseCostFromDto(value: EnterpriseCostValueDto): CostValue {
  const amount = (input: { readonly amount: string; readonly currency: string }) =>
    Money.of(parseEnterpriseDecimal(input.amount), input.currency)
  return value.status === 'calculated'
    ? calculatedCost(amount(value.value))
    : value.status === 'not_applicable'
      ? notApplicableCost(value.reasonCode)
      : unknownCost(
          value.reasonCode,
          value.missingFields,
          value.knownPartial === undefined ? undefined : amount(value.knownPartial),
        )
}
export function enterpriseCostToDto(value: CostValue): EnterpriseCostValueDto {
  const amount = (input: Money) => ({ amount: input.amount.toString(), currency: input.currency })
  return value.status === 'calculated'
    ? { status: 'calculated', value: amount(value.value) }
    : value.status === 'not_applicable'
      ? { status: 'not_applicable', reasonCode: value.reasonCode }
      : {
          status: 'unknown',
          reasonCode: value.reasonCode,
          missingFields: [...value.missingFields],
          ...(value.knownPartial === undefined ? {} : { knownPartial: amount(value.knownPartial) }),
        }
}
export function alternativeToDto(value: AlternativeRevision): AlternativeRevisionDto {
  return {
    ...value,
    components: value.components.map((component) => ({
      ...component,
      costLines: component.costLines.map((line) => ({
        ...line,
        cost: enterpriseCostToDto(line.cost),
      })),
    })),
  }
}
