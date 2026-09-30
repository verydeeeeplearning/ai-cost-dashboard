import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { PublishedPriceReader } from '@/application/platform/ports/published-prices'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import {
  gpuPriceEntriesOf,
  mergeReleaseGpuPrices,
} from '@/application/reference-data/release-gpu-prices'
import { createBundledGpuPriceRepository, LATEST_GPU_PRICE_CATALOG_ID } from './bundled-benchmarks'
import type { GpuPriceCatalogDocument } from './gpu-price-catalog-schema'

/** 발행 릴리스로 만든 GPU 가격 목록 ID의 접두어다. 번들 목록 ID(gpu-prices-연월)와 겹치지 않는다. */
export const RELEASE_GPU_PRICE_CATALOG_PREFIX = 'gpu-prices-release-'

const RELEASE_ID = /^[a-z0-9][a-z0-9-]*$/
const MAX_CATALOG_ID_LENGTH = 64

/** 공개 릴리스의 GPU 가격 목록 ID다. 목록 ID 규칙을 충족하지 못하는 릴리스 ID이면 null이다. */
export function releaseGpuPriceCatalogIdOf(releaseId: string): string | null {
  const catalogId = `${RELEASE_GPU_PRICE_CATALOG_PREFIX}${releaseId}`
  return RELEASE_ID.test(releaseId) && catalogId.length <= MAX_CATALOG_ID_LENGTH ? catalogId : null
}

/** 릴리스 GPU 가격 목록 ID의 릴리스 ID다. 번들 목록 ID이면 null이다. */
export function releaseIdOfGpuPriceCatalog(catalogId: string): string | null {
  if (!catalogId.startsWith(RELEASE_GPU_PRICE_CATALOG_PREFIX)) return null
  const releaseId = catalogId.slice(RELEASE_GPU_PRICE_CATALOG_PREFIX.length)
  return releaseGpuPriceCatalogIdOf(releaseId) === catalogId ? releaseId : null
}

/** GPU 가격 목록을 번들 목록과 같은 JSON 형식으로 바꾼다. */
export function gpuPriceCatalogDocumentOf(catalog: GpuPriceCatalog): GpuPriceCatalogDocument {
  return {
    schemaVersion: 1,
    catalogId: catalog.catalogId,
    sourceNote: catalog.sourceNote,
    entries: catalog.entries.map(({ hourlyPerGpu, gpusPerUnit, pricingCondition, ...entry }) => {
      const common = {
        ...entry,
        hourlyPerGpu: hourlyPerGpu.toString(),
        gpusPerUnit: gpusPerUnit.toString(),
      }
      return entry.source === 'public_list'
        ? { ...common, source: 'public_list', pricingCondition: pricingCondition ?? 'on_demand' }
        : { ...common, source: 'reference_estimate' }
    }),
  }
}

export interface ReleaseGpuPriceCatalogDependencies {
  readonly reader: PublishedPriceReader
  /** 교체 대상인 번들 GPU 가격 목록이다. 기본값은 번들 최신 목록이다. */
  readonly bundled?: GpuPriceCatalogRepository
}

/**
 * 공개 발행 릴리스의 GPU 시간 가격으로 만든 GPU 가격 목록의 서버 저장소다(2D 7-3). 목록은 번들 목록의 공개 가격 중
 * 발행 가격이 있는 공급업체의 가격을 교체한 목록이다. 적용 기간은 릴리스 발행일 기준으로 확인하므로, 같은 릴리스
 * 목록은 조회 날짜와 관계없이 같은 내용이다. 따라서 발행 릴리스의 목록은 한 번만 만들고, GPU 가격이 없는 릴리스도
 * 다시 조회하지 않는다.
 */
export class ReleaseGpuPriceCatalogs {
  private readonly documents = new Map<string, Promise<GpuPriceCatalogDocument | null>>()
  private readonly bundled: GpuPriceCatalogRepository

  constructor(private readonly dependencies: ReleaseGpuPriceCatalogDependencies) {
    this.bundled = dependencies.bundled ?? createBundledGpuPriceRepository()
  }

  /** 새 견적이 사용하는 GPU 가격 목록 ID다. 현재 자료 묶음(A2)이 이 ID를 반환한다. */
  async latestCatalogId(): Promise<string> {
    const current = await this.dependencies.reader.currentPublicReleaseId()
    const catalogId = current === null ? null : releaseGpuPriceCatalogIdOf(current)
    if (catalogId === null) return LATEST_GPU_PRICE_CATALOG_ID
    return (await this.document(catalogId)) === null ? LATEST_GPU_PRICE_CATALOG_ID : catalogId
  }

  /** 릴리스 목록의 JSON 원문이다. 번들 목록 ID, 없는 릴리스, GPU 가격이 없는 릴리스는 null이다. */
  document(catalogId: string): Promise<GpuPriceCatalogDocument | null> {
    const releaseId = releaseIdOfGpuPriceCatalog(catalogId)
    if (releaseId === null) return Promise.resolve(null)
    let reading = this.documents.get(catalogId)
    if (reading === undefined) {
      reading = this.build(catalogId, releaseId)
      this.documents.set(catalogId, reading)
      reading.catch(() => this.documents.delete(catalogId))
    }
    return reading
  }

  private async build(
    catalogId: string,
    releaseId: string,
  ): Promise<GpuPriceCatalogDocument | null> {
    const release = await this.dependencies.reader.releasePrices(releaseId, ['gpu_hour'])
    if (release === null) return null
    const date = release.publishedAt.slice(0, 10)
    const catalog = mergeReleaseGpuPrices(
      await this.bundled.getCatalog(),
      gpuPriceEntriesOf(release.prices, { today: date, asOf: date }),
      { catalogId, releaseId, publishedAt: release.publishedAt },
    )
    return catalog === null ? null : gpuPriceCatalogDocumentOf(catalog)
  }
}
