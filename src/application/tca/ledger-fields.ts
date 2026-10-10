import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'

type Metadata =
  | 'id'
  | 'entityId'
  | 'organizationId'
  | 'dataMode'
  | 'revisionNo'
  | 'parentRevisionId'
  | 'schemaVersion'
  | 'payloadHash'
  | 'createdAt'
  | 'createdBy'
export type TcaBoundaryFields = Omit<CostBoundaryRevision, Metadata>
/** 수동 비용은 서버가 가정·합성으로 분류한다. 원천 사건·개정·부모 식별자를 받지 않는다. */
export type TcaAssumptionLineFields = Omit<
  CostLineRevision,
  | Metadata
  | 'boundaryRevisionId'
  | 'economicEventId'
  | 'origin'
  | 'provenance'
  | 'evidenceLevel'
  | 'includedInLineId'
  | 'unitCharge'
  | 'sourceDecisionFact'
> & { readonly includedInLineKey: string | null }
