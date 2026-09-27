import { ApplicationError } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { currentCatalogDto, type CurrentCatalogDto } from '@/application/platform/dtos/catalog'
import type { CatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'

/** U7: 기본 공개 릴리스의 요약과 내용 해시를 반환한다. */
export class GetCurrentCatalog {
  constructor(
    private readonly dependencies: {
      readonly referenceData: ReferenceDataRepository
      readonly metadata: CatalogMetadataReader
    },
  ) {}

  async execute(): Promise<CurrentCatalogDto> {
    try {
      const releaseId = await this.dependencies.referenceData.getDefaultReleaseId()
      const metadata = await this.dependencies.metadata.get(releaseId)
      if (metadata.scope !== 'public') {
        throw new PlatformError('STORAGE_UNAVAILABLE')
      }
      const release = await this.dependencies.referenceData.getRelease(releaseId)
      return currentCatalogDto(release, metadata)
    } catch (error) {
      if (error instanceof ApplicationError && error.code === 'RELEASE_NOT_FOUND') {
        throw new PlatformError('STORAGE_UNAVAILABLE')
      }
      throw error
    }
  }
}
