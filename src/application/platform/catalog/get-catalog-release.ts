import { ApplicationError } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { catalogReleaseDto, type CatalogReleaseDto } from '@/application/platform/dtos/catalog'
import type { CatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'

/** U8: 공개 릴리스의 견적 방식, 배포 방식 수, 환율, 알려진 문제를 요약한다. */
export class GetCatalogRelease {
  constructor(
    private readonly dependencies: {
      readonly referenceData: ReferenceDataRepository
      readonly metadata: CatalogMetadataReader
    },
  ) {}

  async execute(releaseId: string): Promise<CatalogReleaseDto> {
    const metadata = await this.dependencies.metadata.get(releaseId)
    if (metadata.scope !== 'public') {
      throw new ApplicationError('RELEASE_NOT_FOUND', '공개 기준정보 릴리스를 찾을 수 없다.')
    }
    const release = await this.dependencies.referenceData.getRelease(releaseId)
    return catalogReleaseDto(release, { ...metadata, scope: 'public' })
  }
}
