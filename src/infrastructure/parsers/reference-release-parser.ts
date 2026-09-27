import type {
  ParsedReferenceRelease,
  ReferenceReleaseParser,
} from '@/application/platform/ports/reference-release-parser'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'

/** 2A의 구조 및 교차 항목 규칙으로 번들 릴리스와 모델 목록을 검증한다. */
export class BundledReferenceReleaseParser implements ReferenceReleaseParser {
  parseRelease(raw: unknown): ParsedReferenceRelease {
    const { releaseId, title, currency, priceAsOf, verification } = parseReferenceRelease(raw)
    return { releaseId, title, currency, priceAsOf, verification }
  }

  async parseCatalog(releaseId: string, raw: unknown): Promise<void> {
    const repository = new JsonModelCatalogRepository({ [releaseId]: async () => raw })
    await repository.getCatalog(releaseId)
  }
}
