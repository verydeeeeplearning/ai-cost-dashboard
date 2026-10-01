import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ContractPolicy, ImpactSummary } from './change-sets'
import type { CatalogDefinitionChange } from '@/domain/platform/publication/catalog-changes'
import type { ModelIdentityReferences } from './catalog-publication-writer'

/** 기반 릴리스에 가격 항목을 반영해 만든 다음 버전의 문서다. 아직 저장하지 않은 초안이다. */
export interface CompiledRelease {
  readonly releaseId: string
  readonly releaseDocument: unknown
  readonly modelCatalogDocument: unknown
  /** 배포 대안의 계산 가격 선택이 사용하는 논리 키다. */
  readonly usedLogicalKeys: readonly string[]
}

/** 적재·발행한 릴리스의 원문 문서를 읽는다. 없으면 null이다. 범위 권한은 호출자가 먼저 확인한다. */
export interface ReleaseDocumentSource {
  read(
    releaseId: string,
  ): Promise<{ readonly releaseDocument: unknown; readonly modelCatalogDocument: unknown } | null>
}

export interface CompileReleaseRequest {
  readonly baseReleaseId: string
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly basePublicReleaseId: string | null
  readonly contractPolicy: ContractPolicy | null
  /** 다음 버전의 전체 가격 항목이다. ID와 내용 해시를 포함한다. */
  readonly prices: readonly PriceRevision[]
  /** 기반에서 그대로 이어받는 가격 외 항목(예: bootstrap 호환 항목)의 개정 ID다. */
  readonly carriedRevisionIds?: readonly string[]
  readonly definitionChanges?: readonly CatalogDefinitionChange[]
  readonly modelIdentity?: ModelIdentityReferences
  /** 새 공개 기반을 선택해도 이전 계약의 전용 공급 대안을 유지한다. */
  readonly inheritedDefinitionReleaseId?: string | null
  readonly valuationDate?: string
  /** 다음 버전의 이름과 가격 기준 시점이다. 없으면 기반 문서의 값을 사용한다. */
  readonly title?: string
  readonly priceAsOf?: string
}

export type CompileReleaseResult =
  | { readonly ok: true; readonly release: CompiledRelease }
  | { readonly ok: false; readonly detail: string }

/**
 * 기반 릴리스와 가격 항목으로 다음 버전의 릴리스·모델 목록 문서를 만들고, 기존 파서와 목록·계산 단가 일치 검사로
 * 확인한다. 외부 통신은 하지 않는다.
 */
export interface ReleaseCompiler {
  /** 기반 릴리스의 모델 목록에 있는 모델 ID다. */
  knownModelIds(baseReleaseId: string): Promise<ReadonlySet<string>>
  compile(request: CompileReleaseRequest): Promise<CompileReleaseResult>
}

/** 고정한 대표 공개 시나리오로 변경 전후 금액을 계산한다. 고객 프로젝트는 열지 않는다. */
export interface ImpactEstimator {
  estimate(input: {
    readonly baseReleaseId: string
    readonly compiled: CompiledRelease
    readonly changedLogicalKeys: readonly string[]
  }): Promise<ImpactSummary>
}
