import { ApplicationError } from '@/application/errors'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CurrentCatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'
import type {
  CatalogPublicationReader,
  ReleaseData,
} from '@/application/platform/ports/catalog-publications'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'

const RELEASE_ID = /^[A-Za-z0-9._-]{1,128}$/

/** P2·P15 응답이다. 불변 원문, 모델 목록, manifest와 DB에 기록한 정규 해시다. */
export interface ReleaseDataDto extends ReleaseData {
  readonly releaseId: string
  readonly scope: ReferenceScope
}

function notFound(error: unknown): never {
  if (error instanceof ApplicationError && error.code === 'RELEASE_NOT_FOUND')
    throw new PlatformError('RELEASE_NOT_FOUND')
  throw error
}

/**
 * 발행 자료를 읽는다(UC02). 저장소는 요청 범위(공개 또는 조직과 행위자)로 고정되어 있으므로, 다른 범위의 버전은
 * 존재를 알리지 않고 RELEASE_NOT_FOUND다. 원문·모델 목록·manifest의 해시와 항목 참조는 저장소가 확인한다.
 */
export class ReadReleaseData {
  constructor(
    private readonly publications: CatalogPublicationReader,
    private readonly scope: ReferenceScope,
  ) {}

  async execute(releaseId: string): Promise<ReleaseDataDto> {
    if (!RELEASE_ID.test(releaseId)) throw new PlatformError('RELEASE_NOT_FOUND')
    const data = await this.publications.readData(releaseId).catch(notFound)
    return { releaseId, scope: this.scope, ...data }
  }
}

export interface OrganizationCatalogCurrentDto {
  readonly publicRelease: {
    readonly releaseId: string
    readonly generation: number
    readonly contentHash: string
  }
  /** 조직의 현재 계약 버전이다. 선택한 공개 버전을 기반으로 하지 않으면 null이다. */
  readonly currentContractReleaseId: string | null
  readonly contracts: readonly {
    readonly releaseId: string
    readonly title: string
    readonly publishedAt: string
    readonly contractPolicy: 'contract_required' | 'contract_then_public'
    readonly isCurrent: boolean
  }[]
  /** 선택한 공개 버전에서 사용할 수 있는 정책이다. 공개 전용은 항상 포함한다. */
  readonly policies: readonly ('public_only' | 'contract_required' | 'contract_then_public')[]
}

/** 기존 불변 원문을 바꾸지 않고 발행에 고정한 수집 가격을 조회한다. */
export class ReadReleasePrices {
  constructor(private readonly publications: CatalogPublicationReader) {}

  async execute(releaseId: string): Promise<PublishedPriceObservationData> {
    if (!RELEASE_ID.test(releaseId)) throw new PlatformError('RELEASE_NOT_FOUND')
    if (this.publications.readPriceObservations === undefined)
      throw new PlatformError('STORAGE_UNAVAILABLE')
    return this.publications.readPriceObservations(releaseId).catch(notFound)
  }
}

/**
 * 조직 구성원이 새 견적에 선택할 수 있는 공개 버전과 계약 버전을 읽는다(P16). 공개 버전을 지정하지 않으면 현재 공개
 * 버전을 사용한다. 철회하지 않았고 선택한 공개 버전을 기반으로 발행한 계약만 반환하며, 다른 공개 버전의 계약을 섞지
 * 않는다.
 */
export class ReadOrganizationCatalogCurrent {
  constructor(
    private readonly dependencies: {
      readonly publicMetadata: CurrentCatalogMetadataReader
      readonly organizationPublications: CatalogPublicationReader
    },
  ) {}

  async execute(publicReleaseId: string | null): Promise<OrganizationCatalogCurrentDto> {
    if (publicReleaseId !== null && !RELEASE_ID.test(publicReleaseId))
      throw new PlatformError('VALIDATION_FAILED', '공개 버전 ID 형식이 아니다.')
    const current = await this.dependencies.publicMetadata.getCurrent().catch(notFound)
    const target = publicReleaseId ?? current.releaseId
    const page = await this.dependencies.organizationPublications
      .list({ limit: 100, includeWithdrawn: false })
      .catch(notFound)
    const contracts = page.items
      .filter((item) => item.basePublicReleaseId === target && item.contractPolicy !== null)
      .map((item) => ({
        releaseId: item.releaseId,
        title: item.title,
        publishedAt: item.publishedAt,
        contractPolicy: item.contractPolicy!,
        isCurrent: item.isCurrent,
      }))
    return {
      publicRelease: {
        releaseId: current.releaseId,
        generation: current.generation,
        contentHash: current.contentHash,
      },
      currentContractReleaseId:
        contracts.find((contract) => contract.releaseId === page.currentReleaseId)?.releaseId ??
        null,
      contracts,
      policies: [
        'public_only',
        ...[...new Set(contracts.map((contract) => contract.contractPolicy))].sort(),
      ],
    }
  }
}
