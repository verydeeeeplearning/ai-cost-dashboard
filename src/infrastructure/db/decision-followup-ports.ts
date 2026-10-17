import 'server-only'
import { DrizzleEnterpriseReviewReader } from './repositories/enterprise-review-reader'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type {
  DecisionFollowupReadPorts,
  DecisionFollowupWritePorts,
} from '@/application/enterprise/ports/decision-followup-comparisons'
import type {
  DecisionValueAttributionReadPorts,
  DecisionValueAttributionWritePorts,
} from '@/application/enterprise/ports/decision-value-attributions'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleDecisionApplicationCoverageRepository } from './repositories/decision-application-coverage-repository'
import { DrizzleDecisionFollowupComparisonRepository } from './repositories/decision-followup-comparison-repository'
import { DrizzleDecisionValueAttributionRepository } from './repositories/decision-value-attribution-repository'
import { DrizzleDecisionFollowupSourceReader } from './decision-followup-source-reader'
import { DrizzleDecisionValueAttributionSourceReader } from './decision-value-attribution-source-reader'
import { DrizzleDecisionApplicationCoverageSourceReader } from './decision-application-coverage-source-reader'
import type {
  DecisionApplicationCoverageReadPorts,
  DecisionApplicationCoverageWritePorts,
  SyntheticDecisionApplicationCoverageFeed,
} from '@/application/enterprise/ports/decision-application-coverages'
export interface DecisionFollowupInfrastructureDependencies {
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly decisions: Pick<EnterpriseDecisions, 'readDecisionEvaluationInSnapshot'> &
    Partial<Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>>
  readonly coverageFeed?: SyntheticDecisionApplicationCoverageFeed
  readonly monitorSamplesEnabled?: boolean
}
export function createDecisionFollowupReadPorts(
  db: PlatformDatabase,
  native: ObservationReadPorts,
  deps: DecisionFollowupInfrastructureDependencies,
): {
  followupComparisons: DecisionFollowupReadPorts
  valueAttributions: DecisionValueAttributionReadPorts
  applicationCoverages: DecisionApplicationCoverageReadPorts
} {
  const followupComparisons: DecisionFollowupReadPorts = {
    currentAccess: native.currentAccess,
    sources: new DrizzleDecisionFollowupSourceReader({
      native,
      coverages: new DrizzleDecisionApplicationCoverageRepository(db),
      decisions: deps.decisions,
      reports: new DrizzleEnterpriseReviewReader(db, native, native.observations),
      hasher: deps.hasher,
    }),
    comparisons: new DrizzleDecisionFollowupComparisonRepository(db),
  }
  return {
    followupComparisons,
    applicationCoverages: {
      currentAccess: native.currentAccess,
      coverages: new DrizzleDecisionApplicationCoverageRepository(db),
      sources: new DrizzleDecisionApplicationCoverageSourceReader(native, deps.coverageFeed),
    },
    valueAttributions: {
      currentAccess: native.currentAccess,
      sources: new DrizzleDecisionValueAttributionSourceReader(
        native,
        followupComparisons,
        deps.hasher,
      ),
      attributions: new DrizzleDecisionValueAttributionRepository(db),
    },
  }
}
export function createDecisionFollowupWritePorts(
  db: PlatformDatabase,
  native: ObservationTransactionalPorts,
  deps: DecisionFollowupInfrastructureDependencies,
): {
  followupComparisons: DecisionFollowupWritePorts
  valueAttributions: DecisionValueAttributionWritePorts
  applicationCoverages: DecisionApplicationCoverageWritePorts
} {
  const read = createDecisionFollowupReadPorts(db, native, deps)
  const followupComparisons: DecisionFollowupWritePorts = {
    ...read.followupComparisons,
    currentAccess: native.currentAccess,
    comparisons: new DrizzleDecisionFollowupComparisonRepository(db, true),
    audit: {
      recordComparison: (c, document) =>
        recordAuditEvent(
          c,
          {
            organizationId: document.organizationId,
            action: 'enterprise.followup_comparison_recorded',
            targetId: document.id,
            afterRevisionId: document.id,
            details: {
              evaluationRunId: document.evaluationRunId,
              fingerprint: document.evaluationFingerprint,
              syntheticDependency: document.syntheticDependency,
            },
          },
          native.audit,
        ),
    },
  }
  return {
    followupComparisons,
    applicationCoverages: {
      ...read.applicationCoverages,
      currentAccess: native.currentAccess,
      coverages: new DrizzleDecisionApplicationCoverageRepository(db, true),
      audit: {
        recordCoverage: (c, document) =>
          recordAuditEvent(
            c,
            {
              organizationId: document.organizationId,
              action: 'enterprise.application_coverage_recorded',
              targetId: document.id,
              afterRevisionId: document.id,
              details: {
                executionObservationRevisionId: document.executionObservationRevisionId,
                sourceFactRevisionId: document.sourceFactRevisionId,
                syntheticDependency: document.syntheticDependency,
              },
            },
            native.audit,
          ),
      },
    },
    valueAttributions: {
      ...read.valueAttributions,
      currentAccess: native.currentAccess,
      attributions: new DrizzleDecisionValueAttributionRepository(db, true),
      audit: {
        recordAttribution: (c, document) =>
          recordAuditEvent(
            c,
            {
              organizationId: document.organizationId,
              action: 'enterprise.value_attribution_recorded',
              targetId: document.id,
              afterRevisionId: document.id,
              details: {
                comparisonId: document.comparisonId,
                valueClaimRevisionId: document.valueClaimRevisionId,
                syntheticDependency: document.syntheticDependency,
              },
            },
            native.audit,
          ),
      },
    },
  }
}
