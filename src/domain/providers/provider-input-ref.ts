import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { ProviderPriceRevision } from './provider-offering'
export interface ProviderInputRef {
  readonly inputId: string
  readonly inputHash: string
  readonly priceBasis: ProviderPriceRevision['priceBasis']
}
export function assertProviderInputRef(ref: ProviderInputRef): void {
  assertEnterpriseUuid(ref.inputId)
  if (
    !/^[a-f0-9]{64}$/.test(ref.inputHash) ||
    !['public_reference', 'reviewed_quote', 'hypothesis'].includes(ref.priceBasis)
  )
    throw new InvalidInputError('providerInput', '고정 공급 입력과 가격 근거가 필요합니다.')
}
