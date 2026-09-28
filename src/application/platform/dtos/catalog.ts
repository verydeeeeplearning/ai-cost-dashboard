import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import type { CatalogMetadata } from '@/application/platform/ports/catalog-metadata'

export type { PriceRevision as PriceRevisionDto } from '@/domain/platform/catalog/price-revision'
export type { ProviderModelMapping as ModelMappingDto } from '@/domain/platform/catalog/model-mapping'

/** A2의 기본 기준정보 릴리스 요약이다. */
export interface CurrentCatalogDto {
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
  readonly verification: 'unverified' | 'verified'
  readonly contentHash: string
  readonly loadedAt: string
}

/** A3의 기준정보 릴리스 공개 요약이다. */
export interface CatalogReleaseDto extends CurrentCatalogDto {
  readonly scope: 'public'
  readonly currency: string
  readonly status: 'published'
  readonly workloadSets: readonly { readonly id: string; readonly name: string }[]
  readonly deploymentOptionCount: number
  readonly exchangeRates: readonly {
    readonly currency: string
    readonly rate: string
    readonly asOf: string
  }[]
  readonly knownIssues: readonly { readonly id: string; readonly title: string }[]
}

/** DB 열과 2A 릴리스 값을 A2 응답으로 바꾼다. */
export function currentCatalogDto(
  release: ReferenceRelease,
  metadata: CatalogMetadata,
): CurrentCatalogDto {
  return {
    releaseId: release.releaseId,
    title: release.title,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    contentHash: metadata.contentHash,
    loadedAt: metadata.loadedAt,
  }
}

/** 계산에 필요하지 않은 원문과 출처는 제외하고 A3의 공개 요약을 만든다. */
export function catalogReleaseDto(
  release: ReferenceRelease,
  metadata: CatalogMetadata & { readonly scope: 'public' },
): CatalogReleaseDto {
  return {
    ...currentCatalogDto(release, metadata),
    scope: 'public',
    currency: release.currency,
    status: metadata.status,
    workloadSets: release.workloadSets.map(({ id, name }) => ({ id, name })),
    deploymentOptionCount: release.options.length,
    exchangeRates: release.exchangeRates.map(({ currency, rate, asOf }) => ({
      currency,
      rate: rate.toString(),
      asOf,
    })),
    knownIssues: release.knownIssues.map(({ id, title }) => ({ id, title })),
  }
}
