import { Decimal } from '@/domain/value-objects/decimal'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { type EnterprisePeriod } from '@/domain/enterprise/context'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type {
  ProviderFrozenInput,
  ProviderOfferingRevision,
  ProviderPriceRevision,
} from './provider-offering'

export { assertProviderInputRef, type ProviderInputRef } from './provider-input-ref'
import { assertProviderInputRef, type ProviderInputRef } from './provider-input-ref'
export const PROVIDER_INPUT_TAG = 'provider-input/1'
export function providerInputTags(ref: ProviderInputRef): readonly string[] {
  assertProviderInputRef(ref)
  return [
    PROVIDER_INPUT_TAG,
    'provider-input-ref/' + ref.inputId.toLowerCase() + '/' + ref.inputHash,
    'provider-price-basis/' + ref.priceBasis,
  ]
}
export function readProviderInputRef(tags: readonly string[]): ProviderInputRef | null {
  const selected = tags.filter(
    (t) => t.startsWith('provider-input') || t.startsWith('provider-price-basis/'),
  )
  if (!selected.length) return null
  const refs = selected.filter((t) => t.startsWith('provider-input-ref/'))
  const bases = selected.filter((t) => t.startsWith('provider-price-basis/'))
  if (
    selected.length !== 3 ||
    selected.filter((t) => t === PROVIDER_INPUT_TAG).length !== 1 ||
    refs.length !== 1 ||
    bases.length !== 1
  )
    throw new InvalidInputError('providerInput', '공급 입력 proof는 중복 없이 완전해야 합니다.')
  const parts = refs[0]!.split('/')
  if (parts.length !== 3 || parts[1] !== parts[1]!.toLowerCase())
    throw new InvalidInputError('providerInput', '정규화한 고정 개정이 필요합니다.')
  const ref = {
    inputId: parts[1]!,
    inputHash: parts[2]!,
    priceBasis: bases[0]!.slice('provider-price-basis/'.length) as ProviderInputRef['priceBasis'],
  }
  assertProviderInputRef(ref)
  return ref
}
export function providerInputPeriodMatches(a: EnterprisePeriod, b: EnterprisePeriod): boolean {
  return (
    a.timeZone === b.timeZone &&
    Date.parse(a.start) === Date.parse(b.start) &&
    Date.parse(a.end) === Date.parse(b.end)
  )
}
export function providerCommercialCost(
  fields: CommercialPlanFields,
  input: ProviderFrozenInput,
  price: ProviderPriceRevision,
  offering: ProviderOfferingRevision,
): CommercialPlanFields {
  if (
    input.purpose !== 'calculation_input' ||
    !providerInputPeriodMatches(fields.period, price.period) ||
    fields.currency !== input.priceSubtotal.currency
  )
    throw new InvalidInputError(
      'providerInput',
      '상품 원가의 용도·기간·원통화가 고정 공급 입력과 같아야 합니다.',
    )
  return {
    ...fields,
    providerInput: {
      inputId: input.id,
      inputHash: input.payloadHash,
      priceBasis: price.priceBasis,
    },
    cost: {
      amount: input.priceSubtotal.amount,
      complete: false,
      supportIncluded: offering.supportScope === 'included',
    },
  }
}
/** 공급 가격 부분합은 전체 원가·실측 공수·고객 판매 가격을 확정하지 않습니다. */
export function assertProviderCostLine(
  line: CostLineRevision,
  input: ProviderFrozenInput,
  price: ProviderPriceRevision,
): void {
  const ref = readProviderInputRef(line.tags)
  const amount = line.originalAmount.status === 'calculated' ? line.originalAmount.value : null
  if (
    !ref ||
    ref.inputId !== input.id ||
    ref.inputHash !== input.payloadHash ||
    ref.priceBasis !== price.priceBasis ||
    input.purpose !== 'calculation_input' ||
    !providerInputPeriodMatches(line.servicePeriod, price.period) ||
    !amount ||
    amount.amount.toString() !== input.priceSubtotal.amount ||
    amount.currency !== input.priceSubtotal.currency ||
    line.quantity?.value !== input.quantity ||
    line.quantity?.unit !== input.unit ||
    line.rate?.amount.toString() !== Decimal.parse(price.unitPrice.amount).toString() ||
    line.rate?.currency !== price.unitPrice.currency ||
    line.rateUnitQuantity !== '1' ||
    line.schemaVersion !== 1 ||
    line.unitCharge !== undefined ||
    line.sourceProjection !== undefined ||
    line.origin !== 'manual_assumption' ||
    line.evidenceLevel !== 'assumed' ||
    !line.provenance.syntheticDependency ||
    line.provenance.sourceKind !== 'user_assumption' ||
    line.chargeType !== 'charge' ||
    line.inclusion !== 'separate' ||
    line.includedInLineId !== null ||
    line.scope.kind !== 'unallocated' ||
    line.evidence.length !== 0 ||
    line.recurrence !== 'metered' ||
    line.recognitionPolicy !== 'as_reported' ||
    !['compute', 'model_api'].includes(line.categoryId) ||
    line.legacyComponent !== 'compute'
  )
    throw new InvalidInputError(
      'providerInput',
      '가격·수량·단위·고정 입력·기간의 보존된 비용 행이 필요합니다.',
    )
}
