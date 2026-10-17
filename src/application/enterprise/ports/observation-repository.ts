import type { RevenueImportRepository } from './revenue-import-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ObservationKind, ObservationRevision } from '@/domain/enterprise/observation-record'
export interface ObservationHead {
  readonly revision: ObservationRevision
  readonly generation: number
}
export interface EnterpriseObservationRepository extends RevenueImportRepository {
  getRevision(
    scope: EnterpriseScope,
    kind: ObservationKind,
    revisionId: string,
  ): Promise<ObservationRevision | null>
  current(
    scope: EnterpriseScope,
    kind: ObservationKind,
    entityId: string,
  ): Promise<ObservationHead | null>
  /** 쓰기 전용이며 기존 revise CAS와 같은 identity row를 잠급니다. */
  lockCurrent?(
    scope: EnterpriseScope,
    kind: ObservationKind,
    entityId: string,
  ): Promise<ObservationHead | null>
  save(
    revision: ObservationRevision,
    expected: { readonly revisionId: string | null; readonly generation: number },
  ): Promise<boolean>
  confirmRevenue(
    revision: Extract<ObservationRevision, { recordKind: 'revenue_dataset' }>,
    expected: { readonly revisionId: string | null; readonly generation: number },
    importGeneration: number,
    validationHash: string,
  ): Promise<boolean>
  findSignal(
    scope: EnterpriseScope,
    conditionRevisionId: string,
    targetRevisionId: string,
    causeKey: string,
  ): Promise<ObservationHead | null>
}
