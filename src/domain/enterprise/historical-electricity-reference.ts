import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseText } from './business-service'
import { assertEnterprisePeriod } from './context'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { sumCosts, unknownCost } from '@/domain/value-objects/cost-value'
import {
  calculateKoreanElectricityCost,
  type KoreanElectricityInput,
  type KoreanElectricityTariff,
} from './korean-electricity-cost'

/** 원문 기준일을 효력 종료일이나 현재 계약 적용일로 승격하지 않습니다. */
export interface HistoricalElectricityTariff extends Omit<
  KoreanElectricityTariff,
  'effectivePeriod'
> {
  readonly sourceDate: string
}
export interface HistoricalElectricityAdoption {
  readonly temporalPolicy: 'historical_snapshot_reference'
  readonly reason: string
}
export function calculateHistoricalElectricityReference(input: {
  readonly profile: Omit<KoreanElectricityInput, 'tariffs'>
  readonly reference: HistoricalElectricityTariff
  readonly adoption: HistoricalElectricityAdoption
}) {
  assertEnterprisePeriod(input.profile.period)
  assertEnterpriseText(input.adoption.reason, 'adoptionReason', 1000)
  if (
    input.adoption.temporalPolicy !== 'historical_snapshot_reference' ||
    !isCatalogDate(input.reference.sourceDate)
  )
    throw new InvalidInputError(
      'temporalPolicy',
      '과거 요금의 기준일과 명시 참고 정책이 필요합니다.',
    )
  const profile = input.profile.profile
  if (
    !profile ||
    ['country', 'region', 'contractType', 'voltage', 'option'].some(
      (key) =>
        profile[key as keyof typeof input.reference.profile] !==
        input.reference.profile[key as keyof typeof input.reference.profile],
    )
  )
    throw new InvalidInputError(
      'profile',
      '고정 지역·계약종별·전압·요금 선택이 공개 참고 요금과 같아야 합니다.',
    )
  // effectivePeriod는 이 명시 시나리오의 계산 구간입니다. 원천의 효력기간으로 저장하지 않습니다.
  const adopted: KoreanElectricityTariff = {
    ...input.reference,
    effectivePeriod: input.profile.period,
  }
  const result = calculateKoreanElectricityCost({ ...input.profile, tariffs: [adopted] })
  const subtotal = sumCosts([
    result.allocatedBasic,
    result.energy,
    result.adjustments,
    result.taxes,
  ])
  const serviceCost =
    input.reference.profile.region === 'regional_applicability_unconfirmed' &&
    subtotal.status !== 'not_applicable'
      ? unknownCost(
          'ELECTRICITY_REGION_UNCONFIRMED',
          [
            ...(subtotal.status === 'unknown' ? subtotal.missingFields : []),
            'regionalApplicability',
          ],
          subtotal.status === 'calculated' ? subtotal.value : subtotal.knownPartial,
        )
      : subtotal
  return {
    reference: input.reference,
    adoption: input.adoption,
    applicationPeriod: input.profile.period,
    result,
    // 원래 청구 기본요금과 서비스 배부 기본요금을 더하지 않습니다.
    serviceCost,
    materializable: input.profile.powerInSupplierPrice === 'excluded',
    currentTariffConfirmed: false as const,
    actualInvoiceConfirmed: false as const,
    syntheticDependency: input.profile.syntheticDependency,
  }
}
