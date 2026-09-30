import { ApplicationError } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { currentCatalogDto, type CurrentCatalogDto } from '@/application/platform/dtos/catalog'
import type { CurrentCatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'
import type { CompanionDataRepository } from '@/application/ports/current-data-repository'

/** U7: 기본 공개 릴리스의 요약과 내용 해시, 그 릴리스와 함께 사용하는 현재 자료 묶음(2D 6-1)을 반환한다. */
export class GetCurrentCatalog {
  constructor(
    private readonly dependencies: {
      readonly referenceData: ReferenceDataRepository
      readonly metadata: CurrentCatalogMetadataReader
      readonly companions: CompanionDataRepository
    },
  ) {}

  async execute(): Promise<CurrentCatalogDto> {
    try {
      const metadata = await this.dependencies.metadata.getCurrent()
      if (metadata.scope !== 'public') {
        throw new PlatformError('STORAGE_UNAVAILABLE')
      }
      const [release, companions] = await Promise.all([
        this.dependencies.referenceData.getRelease(metadata.releaseId),
        this.dependencies.companions.getCompanions(),
      ])
      return currentCatalogDto(release, metadata, companions)
    } catch (error) {
      if (error instanceof ApplicationError && error.code === 'RELEASE_NOT_FOUND') {
        throw new PlatformError('STORAGE_UNAVAILABLE')
      }
      throw error
    }
  }
}
