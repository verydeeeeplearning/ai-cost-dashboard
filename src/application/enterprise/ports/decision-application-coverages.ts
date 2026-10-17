import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionApplicationCoverageDocument } from '@/domain/enterprise/decision-application-coverage'
import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionApplicationCoverageFeedEntry } from '../dtos/decision-application-coverage'
import type {
  EnterpriseCurrentReadAccessReader,
  EnterpriseCurrentWriteAccessReader,
} from './current-access-reader'
export interface DecisionApplicationCoverageReader {
  getById(scope: EnterpriseScope, id: string): Promise<DecisionApplicationCoverageDocument | null>
  findProducerEvent(
    scope: EnterpriseScope,
    caseId: string,
    producerEventKey: string,
  ): Promise<DecisionApplicationCoverageDocument | null>
}
export interface DecisionApplicationCoverageRepository extends DecisionApplicationCoverageReader {
  insert(document: DecisionApplicationCoverageDocument): Promise<void>
}
export interface DecisionApplicationCoverageSourceReader {
  readFeed(
    context: RequestContext,
    scope: EnterpriseScope,
    feedId: string,
  ): Promise<DecisionApplicationCoverageFeedEntry>
  requireCurrentSource(
    context: RequestContext,
    document: DecisionApplicationCoverageFeedEntry,
    purpose: 'read' | 'process',
  ): Promise<void>
}
export interface SyntheticDecisionApplicationCoverageFeed {
  get(scope: EnterpriseScope, feedId: string): Promise<DecisionApplicationCoverageFeedEntry>
}
export interface DecisionApplicationCoverageReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly coverages: DecisionApplicationCoverageReader
  readonly sources: DecisionApplicationCoverageSourceReader
}
export interface DecisionApplicationCoverageWritePorts extends Omit<
  DecisionApplicationCoverageReadPorts,
  'currentAccess' | 'coverages'
> {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly coverages: DecisionApplicationCoverageRepository
  readonly audit: {
    recordCoverage(
      context: RequestContext,
      document: DecisionApplicationCoverageDocument,
    ): Promise<void>
  }
}
export interface DecisionApplicationCoverageUnitOfWork {
  readSnapshot<T>(work: (ports: DecisionApplicationCoverageReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (ports: DecisionApplicationCoverageWritePorts) => Promise<T>): Promise<T>
}
