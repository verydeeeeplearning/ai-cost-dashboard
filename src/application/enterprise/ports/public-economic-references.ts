import type {
  PublicEconomicKind,
  PublicEconomicReferenceMetadata,
  PublicEconomicCurrentAccess,
} from '@/domain/enterprise/public-economic-reference'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { DecisionFxReference } from '@/domain/enterprise/decision-currency-conversion'
import type { LaborCostReference } from '@/domain/enterprise/labor-cost-reference'
import type { KoreanElectricityTariff } from '@/domain/enterprise/korean-electricity-cost'

export interface PublicEconomicReferenceRequest {
  readonly kind: PublicEconomicKind
  readonly revisionId: string
  readonly itemId: string
  readonly expectedNormalizedHash?: string
}
export interface PublicEconomicSourceInventory {
  readonly kind: PublicEconomicKind
  readonly availability: 'fixed_reference' | 'not_captured'
  readonly revisions: readonly {
    readonly revisionId: string
    readonly itemCount: number
    readonly normalizedHash: string
  }[]
  readonly limitations: readonly string[]
}
/** 원천 실행 URL이 아닌 고정 ID만 받습니다. 값의 정규화·계산은 각 자료군의 소비자가 수행합니다. */
export interface PublicEconomicReferenceMetadataReader {
  list(): Promise<readonly PublicEconomicSourceInventory[]>
  readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null>
}
export interface PublicEconomicReferenceAccessReader {
  readCurrent(
    reference: PublicEconomicReferenceMetadata,
  ): Promise<Omit<PublicEconomicCurrentAccess, 'at'>>
}

/** 실제 공개 evidence writer가 등록한 출처만 연결합니다. 권리 허용을 부여하는 포트가 아닙니다. */
export interface PublishedPublicEconomicBindingReader {
  findSourceRevision(sourceSchemaVersion: string): Promise<string | null>
}

export interface ObservedApiPriceAssumption {
  readonly policy: 'observed_snapshot/1'
  readonly effectivePeriod: null
  readonly observedAt: string
  readonly retrievedAt: string
  readonly excludedCostComponents: readonly string[]
}

export type PublicEconomicCalculationInput = {
  readonly fixed: {
    readonly revisionId: string
    readonly itemId: string
    readonly normalizedHash: string
  }
} & (
  | {
      readonly kind: 'gpu_price'
      readonly price: PriceRevision
      readonly sourceConfiguration: {
        readonly gpusPerUnit: number
        readonly pricingCondition: string
      }
    }
  | { readonly kind: 'exchange_rate'; readonly reference: DecisionFxReference }
  | { readonly kind: 'labor_statistics'; readonly reference: LaborCostReference }
  | { readonly kind: 'korean_electricity'; readonly tariff: KoreanElectricityTariff }
  | {
      readonly kind: 'api_price'
      readonly price: PriceRevision
      readonly assumption: ObservedApiPriceAssumption
    }
  | { readonly kind: 'benchmark'; readonly points: readonly (readonly (string | number)[])[] }
)

/** 항목 발견은 고정 개정 안에서 수행하며 최신 개정이나 최소가를 임의 선택하지 않습니다. */
export interface PublicEconomicInputReader extends PublicEconomicReferenceMetadataReader {
  listFixedItems(request: {
    readonly kind: PublicEconomicKind
    readonly revisionId: string
    readonly conditions: Readonly<Record<string, string>>
    readonly limit: number
  }): Promise<readonly PublicEconomicReferenceRequest[]>
  readInput(request: PublicEconomicReferenceRequest): Promise<PublicEconomicCalculationInput | null>
}
