import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import type { CatalogSourceRecord } from './ingestion'

export interface ModelSourceObservation {
  readonly kind: string
  readonly providerModelId: string | null
  readonly channel: string | null
  readonly region: string | null
  readonly modelId: string | null
  readonly state: string
  readonly observedAt: string
  readonly evaluatedAt: string | null
  readonly retirementAt?: string | null
  readonly retirementSourceRef?: string | null
}
export interface ModelSourceHistoryRun {
  readonly id: string
  readonly status: string
  readonly cursor: string | null
  readonly lastErrorCode: string | null
  readonly finishedAt: string | null
  readonly observedAt?: string | null
  readonly hasModelListing: boolean
  readonly observations: readonly ModelSourceObservation[]
}
/** 기존 실행과 불변 모델에서 상태를 읽는다. 관측 이력을 별도 테이블에 중복 저장하지 않는다. */
export interface ModelSourceHealthReader {
  read(
    source: CatalogSourceRecord,
    actorUserId: string,
  ): Promise<{
    readonly catalog: ModelCatalog
    readonly registeredAt: Readonly<Record<string, string>>
    readonly runs: readonly ModelSourceHistoryRun[]
  }>
}
