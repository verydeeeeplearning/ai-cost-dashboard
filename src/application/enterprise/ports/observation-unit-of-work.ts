import type { SyntheticCompanyRegistryTransaction } from './synthetic-company-registry'
import type { DecisionWorkItemReader, DecisionWorkItemStore } from './decision-work-items'
import type {
  DecisionFollowupReadPorts,
  DecisionFollowupWritePorts,
} from './decision-followup-comparisons'
import type {
  DecisionValueAttributionReadPorts,
  DecisionValueAttributionWritePorts,
} from './decision-value-attributions'
import type { DecisionMonitorRegistrationTransaction } from './decision-monitor-registration'
import type {
  DecisionApplicationCoverageReadPorts,
  DecisionApplicationCoverageWritePorts,
} from './decision-application-coverages'
import type {
  DecisionWorkSignalReader,
  DecisionWorkSignalStore,
} from './decision-work-signal-store'
import type { EnterpriseReadPorts, EnterpriseTransactionalPorts } from './enterprise-unit-of-work'
import type { UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { EnterpriseObservationRepository } from './observation-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { ReviewCondition, evaluateReviewCondition } from '@/domain/enterprise/review-condition'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataReference } from '../access'
export type ReviewConditionInput = Omit<Parameters<typeof evaluateReviewCondition>[1], 'now'>
/** 어댑터는 source ID의 조직·mode 소유권과 현재 권리 head를 대사합니다. 호출자 제공 과거 rights를 신뢰하지 않습니다. */
export interface ObservationSourceRightsReader {
  current(
    scope: EnterpriseScope,
    sourceRevisionId: string,
    purpose?: 'read' | 'process' | 'internal_report',
  ): Promise<EnterpriseSourceRightsRevision>
}
export interface ObservationReferenceReader {
  isolated?(): ObservationReferenceReader
  requiredReadReferences?(): readonly EnterpriseDataReference[]
  /** 현재 접근과 대상 범위를 검사한 typed 판단 자료만 반환합니다. 미연결·자료 부족은 빈 자료로 남깁니다. */
  reviewData?(
    context: RequestContext,
    scope: EnterpriseScope,
    serviceId: string,
    targetRevisionId: string,
    condition: ReviewCondition,
  ): Promise<ReviewConditionInput>
  require(
    scope: EnterpriseScope,
    serviceId: string,
    kind: 'target_revision' | 'evaluation_run' | 'value_evidence',
    revisionId: string,
    context?: RequestContext,
    purpose?: 'read' | 'process' | 'internal_report',
  ): Promise<void>
}
export interface ObservationReadPorts extends EnterpriseReadPorts {
  readonly applicationCoverages?: DecisionApplicationCoverageReadPorts
  readonly followupComparisons?: DecisionFollowupReadPorts
  readonly valueAttributions?: DecisionValueAttributionReadPorts
  readonly workItems?: DecisionWorkItemReader
  readonly workSignals?: DecisionWorkSignalReader
  readonly observations: Pick<
    EnterpriseObservationRepository,
    'getRevision' | 'current' | 'findSignal' | 'getRevenueImport'
  >
  readonly observationRights: ObservationSourceRightsReader
  readonly observationReferences: ObservationReferenceReader
}
export interface ObservationTransactionalPorts extends EnterpriseTransactionalPorts {
  readonly applicationCoverages?: DecisionApplicationCoverageWritePorts
  readonly syntheticCompanyRegistry?: SyntheticCompanyRegistryTransaction
  readonly decisionMonitors?: DecisionMonitorRegistrationTransaction
  readonly followupComparisons?: DecisionFollowupWritePorts
  readonly valueAttributions?: DecisionValueAttributionWritePorts
  readonly workItems?: DecisionWorkItemStore
  readonly workSignals?: DecisionWorkSignalStore
  readonly observations: EnterpriseObservationRepository
  readonly observationRights: ObservationSourceRightsReader
  readonly observationReferences: ObservationReferenceReader
}
export interface EnterpriseObservationUnitOfWork extends UnitOfWork<ObservationTransactionalPorts> {
  readSnapshot<T>(work: (tx: ObservationReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: ObservationTransactionalPorts) => Promise<T>): Promise<T>
}
