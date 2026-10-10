import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionFeedMappingFields,
  DecisionFeedMappingRevision,
} from '@/domain/enterprise/decision-feed-mapping'
export interface DecisionFeedMappingCodec {
  normalizeFields(input: unknown): DecisionFeedMappingFields
}
export interface DecisionFeedMappingReader {
  listCurrentForService(
    scope: EnterpriseScope,
    serviceId: string,
    limit: number,
  ): Promise<readonly DecisionFeedMappingRevision[]>
  current(
    scope: EnterpriseScope,
    sourceId: string,
    serviceKey: string,
  ): Promise<DecisionFeedMappingRevision | null>
  getRevision(scope: EnterpriseScope, id: string): Promise<DecisionFeedMappingRevision | null>
  findCommand(
    scope: EnterpriseScope,
    actorId: string,
    commandId: string,
  ): Promise<{ revision: DecisionFeedMappingRevision; requestHash: string } | null>
}
export interface DecisionFeedMappingRepository extends DecisionFeedMappingReader {
  append(
    revision: DecisionFeedMappingRevision,
    command: {
      readonly commandId: string
      readonly requestHash: string
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<void>
}
