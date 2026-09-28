import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CatalogListQuery,
  CatalogPublicationReader,
  PublishedCatalogPage,
} from '../ports/catalog-publications'

/** UC01: 조회 범위의 현재 버전과 읽을 수 있는 발행 이력을 반환한다. */
export class ReadPublishedCatalog {
  constructor(private readonly publications: CatalogPublicationReader) {}

  execute(query: CatalogListQuery): Promise<PublishedCatalogPage> {
    if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 100)
      throw new PlatformError('VALIDATION_FAILED', '목록 크기는 1~100이어야 한다.')
    return this.publications.list(query)
  }
}
