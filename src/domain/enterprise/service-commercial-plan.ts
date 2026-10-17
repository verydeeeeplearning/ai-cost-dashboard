import {
  assertProviderInputRef,
  type ProviderInputRef,
} from '@/domain/providers/provider-input-ref'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
export const COMMERCIAL_BILLING_UNITS = [
  'conversation',
  'action',
  'credit',
  'account',
  'effective_completion',
] as const
export type CommercialBillingUnit = (typeof COMMERCIAL_BILLING_UNITS)[number]
export interface CommercialPlanFields {
  readonly providerInput?: ProviderInputRef
  readonly priceTiers?: readonly { readonly upTo: string | null; readonly price: string }[]
  readonly outcomeUnitsPerBillingUnit?: string | null
  readonly period: EnterprisePeriod
  readonly unit: CommercialBillingUnit
  readonly currency: string
  readonly demand: string | null
  readonly price: string | null
  readonly priceBasis: 'user_assumption' | 'customer_evidence' | 'public_competitor'
  readonly qualityRate: string | null
  readonly includedUnits: string
  readonly overagePolicy: 'charge' | 'block'
  readonly unitLimit: string | null
  readonly baseFee: string
  readonly discount: string
  readonly refund: string
  readonly supportCost: string | null
  readonly cost: {
    readonly amount: string
    readonly complete: boolean
    readonly supportIncluded: boolean
  }
  readonly incrementalCost: string | null
}
export interface CustomerSegmentRevision extends EnterpriseScope, EnterpriseRevision {
  readonly serviceId: string
  readonly name: string
  readonly description: string
  readonly syntheticDependency: boolean
}
export interface ServiceCommercialPlanRevision extends EnterpriseScope, EnterpriseRevision {
  readonly serviceId: string
  readonly segmentRevisionId: string
  readonly definitionRevisionId: string
  readonly fields: CommercialPlanFields
  readonly syntheticDependency: boolean
}
export function assertCommercialPlanFields(f: CommercialPlanFields): void {
  assertEnterprisePeriod(f.period)
  if (!COMMERCIAL_BILLING_UNITS.includes(f.unit))
    throw new InvalidInputError('unit', '지원하는 청구 단위를 명시해야 합니다.')
  if (f.providerInput) assertProviderInputRef(f.providerInput)
  let lower = parseEnterpriseDecimal('0')
  for (const [i, tier] of (f.priceTiers ?? []).entries()) {
    if (
      parseEnterpriseDecimal(tier.price).isNegative() ||
      (tier.upTo === null && i !== f.priceTiers!.length - 1) ||
      (tier.upTo !== null && parseEnterpriseDecimal(tier.upTo).compare(lower) <= 0)
    )
      throw new InvalidInputError(
        'priceTiers',
        '요금 구간은 증가하며 마지막 구간만 열린 상한을 가질 수 있습니다.',
      )
    if (tier.upTo !== null) lower = parseEnterpriseDecimal(tier.upTo)
  }
  if (f.priceTiers?.length && f.priceTiers.at(-1)?.upTo !== null)
    throw new InvalidInputError('priceTiers', '마지막 요금 구간에는 열린 상한을 명시해야 합니다.')
  if (
    f.outcomeUnitsPerBillingUnit !== undefined &&
    f.outcomeUnitsPerBillingUnit !== null &&
    !parseEnterpriseDecimal(f.outcomeUnitsPerBillingUnit).isPositive()
  )
    throw new InvalidInputError(
      'outcomeUnitsPerBillingUnit',
      '청구와 유효 결과 단위의 명시적 양수 대응이 필요합니다.',
    )
  for (const name of [
    'demand',
    'price',
    'includedUnits',
    'unitLimit',
    'baseFee',
    'discount',
    'refund',
    'supportCost',
    'incrementalCost',
  ] as const)
    if (f[name] !== null && parseEnterpriseDecimal(f[name] as string, name).isNegative())
      throw new InvalidInputError(name, '상품 가정은 음수일 수 없습니다.')
  if (parseEnterpriseDecimal(f.cost.amount).isNegative())
    throw new InvalidInputError('cost', '상품 원가는 음수일 수 없습니다.')
  if (f.qualityRate !== null) {
    const q = parseEnterpriseDecimal(f.qualityRate)
    if (q.isNegative() || q.compare(parseEnterpriseDecimal('1')) > 0)
      throw new InvalidInputError('qualityRate', '품질 비율은 0~1이어야 합니다.')
  }
  if (!/^[A-Z]{3}$/.test(f.currency))
    throw new InvalidInputError('currency', '원통화가 필요합니다.')
}
export function assertServiceCommercialPlan(value: ServiceCommercialPlanRevision): void {
  assertEnterpriseRevision(value)
  assertCommercialPlanFields(value.fields)
  if (value.fields.providerInput && !value.syntheticDependency)
    throw new InvalidInputError(
      'providerInput',
      '공급 가격 부분합의 상품 원가 가정은 합성 의존을 표시해야 합니다.',
    )
}
