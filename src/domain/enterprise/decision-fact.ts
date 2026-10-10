import type {
  EnterprisePeriod,
  EnterpriseRecognitionBasis,
  EnterpriseScope,
  EnterpriseSourceKind,
} from './context'
import type { DecisionCostCoverage } from './decision-cost-reconciliation'

export const DECISION_FACT_KINDS = [
  'usage',
  'billing',
  'outcome',
  'labor',
  'resource',
  'contract',
  'budget',
  'execution',
  'revenue',
] as const
export type DecisionFactKind = (typeof DECISION_FACT_KINDS)[number]

export interface DecisionFactPayloads {
  readonly usage: {
    readonly providerKey: string | null
    readonly modelKey: string | null
    readonly quantity: string
    readonly unit: 'request' | 'token' | 'gpu_hour'
    readonly inputTokens: string | null
    readonly outputTokens: string | null
    readonly cachedTokens: string | null
  }
  readonly billing: {
    readonly economicEventKey: string
    readonly usageRecordKey: string | null
    readonly amount: string
    readonly currency: string
    readonly recognitionBasis: EnterpriseRecognitionBasis
    readonly chargeType: 'usage' | 'fixed' | 'credit' | 'refund'
    readonly estimated: boolean
    readonly paidAt: string | null
    readonly coverage?: DecisionCostCoverage & {
      readonly usage: {
        readonly sourceId: string
        readonly sourceRecordKey: string
        readonly sourceRevision: string
        readonly payloadHash: string
      }
    }
  }
  readonly outcome: {
    readonly definitionKey: string
    readonly populationId: string
    readonly completedCount: string
    readonly populationCount: string
    readonly eligibleCount: string
    readonly missingCount: string
    readonly qualityPassedCount: string | null
    readonly sloPassedCount: string | null
    readonly jointPassedCount: string | null
    readonly latencyP95Ms: string | null
    readonly jointBasis: 'direct_joint' | 'marginal_only' | 'assumed_joint'
    readonly sampleMethod: 'full_population' | 'sampled' | 'synthetic_sample'
  }
  readonly labor: {
    readonly roleKey: string
    readonly minutes: string | null
    readonly basis: 'recorded' | 'assumed'
  }
  readonly resource: {
    readonly resourceKey: string
    readonly capacity: string | null
    readonly used: string | null
    readonly reserved: string | null
    readonly unit: 'gpu_hour' | 'request' | 'person_hour'
    readonly economicEventKeys: readonly string[]
  }
  readonly contract: {
    readonly contractKey: string
    readonly providerKey: string
    readonly status: 'hypothesis' | 'executed'
    readonly currency: string
    readonly minimumCommitmentAmount: string | null
    readonly renewalNoticeAt: string | null
    readonly terminationAt: string | null
    readonly includesElectricity: boolean | null
    readonly payments: readonly { readonly dueAt: string; readonly amount: string }[] | null
  }
  readonly budget: {
    readonly budgetKey: string
    readonly currency: string
    readonly recognitionBasis: EnterpriseRecognitionBasis
    readonly limit: string
    readonly allocated: string
    readonly policyKey: string
  }
  readonly execution: {
    readonly executionKey: string
    readonly decisionExternalKey: string
    readonly configurationKey: string
    readonly state: 'started' | 'applied' | 'failed' | 'rolled_back'
    readonly appliedAt: string | null
    readonly coverage: string
  }
  readonly revenue: {
    readonly transactionKey: string
    readonly productKey: string
    readonly segmentKey: string
    readonly grossAmount: string
    readonly discountAmount: string
    readonly refundAmount: string
    readonly currency: string
    readonly units: string
  }
}

export interface DecisionFactEnvelope extends EnterpriseScope {
  readonly schemaVersion: 1
  readonly sourceId: string
  readonly sourceRecordKey: string
  readonly sourceRevision: string
  readonly serviceKey: string
  readonly eventTime: string
  readonly observedAt: string
  readonly effectivePeriod: EnterprisePeriod
  readonly operation: 'upsert' | 'correct' | 'cancel'
  readonly supersedes: { readonly sourceRecordKey: string; readonly sourceRevision: string } | null
  readonly sourceKind: Extract<
    EnterpriseSourceKind,
    | 'organization_invoice'
    | 'telemetry'
    | 'labor_record'
    | 'commercial_contract'
    | 'user_assumption'
    | 'synthetic_fixture'
  >
  readonly syntheticDependency: boolean
  readonly completeness: 'complete' | 'partial'
  readonly missingFields: readonly string[]
  readonly provenanceRefs: readonly {
    readonly sourceId: string
    readonly sourceRecordKey: string
    readonly sourceRevision: string
  }[]
  readonly payloadHash: string
}

export type DecisionFact = DecisionFactEnvelope &
  {
    [Kind in DecisionFactKind]: { readonly kind: Kind; readonly data: DecisionFactPayloads[Kind] }
  }[DecisionFactKind]
