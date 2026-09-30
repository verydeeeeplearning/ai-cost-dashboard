import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { Decimal } from '@/domain/value-objects/decimal'
import type {
  CatalogMetadataReader,
  CatalogReadContext,
} from '@/application/platform/ports/catalog-metadata'
import type { ReleaseReferenceSources } from '@/application/platform/ports/release-references'

/** 저장·계산에 사용할 구체 참조와, 그 범위로 고정한 기준정보 저장소다. */
export interface ResolvedReferences {
  /** 실제 계산 스냅숏 ID다. 계약 선택이면 계약 버전, 아니면 공개 버전이다. */
  readonly catalogReleaseId: string
  readonly publicReleaseId: string
  readonly contractReleaseId: string | null
  /** 확인한 환율 개정 ID다. 환율을 선택하지 않았으면 null이다. */
  readonly exchangeRateRevisionId: string | null
  readonly readContext: CatalogReadContext
}

export interface ResolveReferencesRequest {
  readonly input: ScenarioInput
  /** 개정본을 저장하는 조직이다. 조직 계약은 같은 조직의 것만 선택할 수 있다. */
  readonly organizationId: string | null
  readonly actorUserId: string | null
  /**
   * 이전 개정본이 사용한 계산 스냅숏 ID다. 같은 ID를 유지하는 개정·재계산은 철회한 버전도 계속 사용할 수 있고, 새 선택만
   * 철회 상태를 확인한다(D10).
   */
  readonly keptReleaseId: string | null
}

const sameId = (left: string | null, right: string | null) =>
  left !== null && right !== null && left.toLowerCase() === right.toLowerCase()

/** D4에 따라 환율 개정은 1 USD당 표시 통화 금액이다. 기준정보 통화(USD)와 방향이 다른 개정은 사용하지 않는다. */
const FX_BASE_CURRENCY = 'USD'

const fxInvalid = (path: string, code: string, message: string) =>
  new PlatformError('VALIDATION_FAILED', undefined, { fieldErrors: [{ path, code, message }] })

function sameRate(stored: string, selected: string): boolean {
  try {
    return Decimal.parse(stored).equals(Decimal.parse(selected))
  } catch {
    return false
  }
}

/**
 * 선택한 환율 개정을 확인한다(2C 6-2). 공개 개정 또는 같은 조직의 수동 기준만 사용할 수 있고, 다른 조직의 개정과 없는
 * 개정은 존재를 알리지 않도록 같은 오류로 거부한다. 입력에 고정한 값·기준일·제공자와 표시 통화 방향이 개정과 같아야 한다.
 * 기준일이 오래되어도 선택을 최신 개정으로 바꾸지 않는다.
 */
async function resolveExchangeRate(
  request: ResolveReferencesRequest,
  sources: ReleaseReferenceSources,
): Promise<string | null> {
  const references = request.input.references
  const revisionId = references?.exchangeRateRevisionId ?? null
  const selection = references?.exchangeRate
  if (revisionId === null || selection === undefined) return null
  const revision = await sources.fxRevision(revisionId)
  if (
    revision === null ||
    (revision.scope === 'organization' && !sameId(revision.organizationId, request.organizationId))
  )
    throw fxInvalid(
      'references.exchangeRateRevisionId',
      'FX_REVISION_NOT_FOUND',
      '선택한 환율 개정이 없다.',
    )
  if (
    revision.from !== FX_BASE_CURRENCY ||
    revision.to !== request.input.displayCurrency ||
    revision.asOf !== selection.asOf ||
    revision.provider !== selection.provider ||
    !sameRate(revision.rate, selection.rate)
  )
    throw fxInvalid(
      'references.exchangeRate',
      'FX_SELECTION_MISMATCH',
      '선택한 환율 값이 저장한 개정과 다르다.',
    )
  return revision.revisionId
}

/**
 * 계산 참조를 해석한다(UC04). 형식 1~4는 releaseId를 공개 버전으로 읽는다. 형식 5는 공개 버전이 발행한 공개 범위이고,
 * 계약 버전이 같은 조직의 발행 계약이며, 계약의 기반 공개 버전과 정책이 선택과 같은지 확인한다. 다른 조직의 계약과 없는
 * 버전은 존재를 알리지 않도록 같은 RELEASE_NOT_FOUND로 거부한다. 다른 공개 버전의 가격을 자동으로 섞지 않는다.
 */
export async function resolveCalculationReferences(
  request: ResolveReferencesRequest,
  sources: ReleaseReferenceSources,
): Promise<ResolvedReferences> {
  const { input } = request
  const references = input.references
  const publicReleaseId = references?.publicReleaseId ?? input.releaseId
  const kept = sameId(input.releaseId, request.keptReleaseId)

  const published = await sources.describe(publicReleaseId)
  if (published === null || published.scope !== 'public')
    throw new PlatformError('RELEASE_NOT_FOUND')
  if (published.withdrawn && !kept) throw new PlatformError('RELEASE_WITHDRAWN')

  const exchangeRateRevisionId = await resolveExchangeRate(request, sources)
  const contractReleaseId = references?.contractReleaseId ?? null
  if (contractReleaseId === null)
    return {
      catalogReleaseId: published.releaseId,
      publicReleaseId: published.releaseId,
      contractReleaseId: null,
      exchangeRateRevisionId,
      readContext: { kind: 'public' },
    }

  const contract = await sources.describe(contractReleaseId)
  if (
    contract === null ||
    contract.scope !== 'organization' ||
    !sameId(contract.organizationId, request.organizationId)
  )
    throw new PlatformError('RELEASE_NOT_FOUND')
  if (request.actorUserId === null) throw new PlatformError('UNAUTHENTICATED')
  if (contract.basePublicReleaseId !== published.releaseId)
    throw new PlatformError('CONTRACT_BASE_MISMATCH')
  if (contract.contractPolicy !== references?.contractPolicy)
    throw new PlatformError('VALIDATION_FAILED', undefined, {
      fieldErrors: [
        {
          path: 'references.contractPolicy',
          code: 'CONTRACT_POLICY_MISMATCH',
          message: '선택한 정책이 발행한 계약 버전의 정책과 다르다.',
        },
      ],
    })
  if (contract.withdrawn && !kept) throw new PlatformError('RELEASE_WITHDRAWN')
  return {
    catalogReleaseId: contract.releaseId,
    publicReleaseId: published.releaseId,
    contractReleaseId: contract.releaseId,
    exchangeRateRevisionId,
    readContext: {
      kind: 'organization',
      organizationId: request.organizationId!,
      actorUserId: request.actorUserId,
    },
  }
}

/** 해석한 범위로 고정한 기준정보 저장소다. 참조 조회 포트가 없으면(시험용 가짜 저장소) 공개 저장소를 사용한다. */
export function scopedReferenceData(
  tx: {
    readonly referenceData: ReferenceDataRepository
    readonly catalogMetadata: CatalogMetadataReader
    readonly releaseReferences?: ReleaseReferenceSources
  },
  resolved: ResolvedReferences | null,
): {
  readonly referenceData: ReferenceDataRepository
  readonly catalogMetadata: CatalogMetadataReader
} {
  if (tx.releaseReferences === undefined || resolved === null)
    return { referenceData: tx.referenceData, catalogMetadata: tx.catalogMetadata }
  return {
    referenceData: tx.releaseReferences.referenceData(resolved.readContext),
    catalogMetadata: tx.releaseReferences.catalogMetadata(resolved.readContext),
  }
}
