import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
export interface FixedTcaPriceReference {
  readonly price: PriceRevision
  readonly createdAt: string
}
