import { PlatformError } from '@/application/platform/platform-errors'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { providerPriceSubtotal } from '@/domain/providers/provider-offering'
import type { PublicGpuProfileCandidateDto } from './dtos/public-gpu-profile'

/** 청구 단위가 instance_hour인 공개 단가를 GPU 수와 중복 곱하지 않습니다. */
export function projectPublicGpuProfile(
  profile: Pick<
    PublicGpuProfileCandidateDto,
    | 'instanceCount'
    | 'billedHoursPerInstance'
    | 'gpusPerInstance'
    | 'billingUnit'
    | 'electricityPricing'
  >,
  unitPrice: string,
) {
  const count = Decimal.parse(profile.instanceCount),
    hours = Decimal.parse(profile.billedHoursPerInstance)
  if (
    !count.isPositive() ||
    !hours.isPositive() ||
    !Number.isSafeInteger(profile.gpusPerInstance) ||
    profile.gpusPerInstance < 1 ||
    profile.billingUnit !== 'instance_hour' ||
    profile.electricityPricing !== 'not_separately_priced'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const quantity = count.times(hours).toString()
  return {
    quantity,
    unit: 'instance_hour' as const,
    subtotal: Money.of(Decimal.parse(providerPriceSubtotal(unitPrice, quantity)), 'USD'),
    capacityConfirmed: false as const,
    separateElectricityPermitted: false as const,
  }
}
