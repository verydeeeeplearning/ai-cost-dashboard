import type {
  ParsedReferenceRelease,
  ReferenceReleaseParser,
} from '@/application/platform/ports/reference-release-parser'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { validateModelCatalogPrices } from '@/application/reference-data/validate-model-catalog-prices'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { ApplicationError } from '@/application/errors'

/** 2A의 구조 및 교차 항목 규칙으로 번들 릴리스와 모델 목록을 검증한다. */
export class BundledReferenceReleaseParser implements ReferenceReleaseParser {
  parseRelease(raw: unknown): ParsedReferenceRelease {
    const release = parseReferenceRelease(raw)
    if (release.publication !== undefined)
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '신규 발행 형식은 승인한 발행 경로에서 저장해야 한다.',
      )
    const { releaseId, title, currency, priceAsOf, verification } = release
    return { releaseId, title, currency, priceAsOf, verification }
  }

  async parseCatalog(releaseId: string, raw: unknown, releaseDocument: unknown): Promise<void> {
    const repository = new JsonModelCatalogRepository({ [releaseId]: async () => raw })
    const catalog = await repository.getCatalog(releaseId)
    if (catalog.schemaVersion === 2)
      validateModelCatalogPrices(parseReferenceRelease(releaseDocument), catalog)
  }
}
