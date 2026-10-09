import type {
  SharedResourceNativeView,
  SharedResourceNativePreview,
} from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
export const nativeId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const nativeScope = { organizationId: nativeId(201), dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const meta = (n: number) => ({
  ...nativeScope,
  id: nativeId(n),
  entityId: nativeId(n + 100),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-01T00:00:00Z',
  createdBy: nativeId(202),
})
const money = (amount: string) => ({
  status: 'calculated' as const,
  value: { amount, currency: 'KRW' },
})
/** 단위 응답 fixture다. 실제 source proof·권한·SQL 검증의 증거로 사용하지 않는다. */
export const sharedNative: SharedResourceNativeView = {
  boundary: {
    ...meta(801),
    target: { type: 'service', serviceId: nativeId(301), serviceRevisionId: nativeId(302) },
    period,
    reportingCurrency: 'KRW',
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: nativeId(802),
    categoryScope: [],
    expectedInputs: [],
  },
  revision: {
    ...meta(803),
    boundaryRevisionId: nativeId(801),
    lines: [
      {
        ...meta(804),
        boundaryRevisionId: nativeId(801),
        economicEventId: nativeId(805),
        sourceLineKey: 'synthetic-shared-resource',
        categoryId: 'platform',
        legacyComponent: 'software',
        tags: [],
        origin: 'manual_assumption',
        provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
        evidenceLevel: 'assumed',
        chargeType: 'charge',
        originalAmount: money('3000000'),
        fx: null,
        quantity: null,
        rate: null,
        rateUnitQuantity: null,
        servicePeriod: period,
        cashDate: null,
        recognitionPolicy: 'as_reported',
        recurrence: 'recurring',
        inclusion: 'separate',
        includedInLineId: null,
        scope: {
          kind: 'shared_pool',
          resourceId: nativeId(806),
          resourceRevisionId: nativeId(807),
        },
        ownerRole: 'synthetic-owner',
        taxRecoverable: null,
        evidence: [],
        assumptions: ['합성 서버 응답 fixture'],
      },
    ],
  },
  allocation: {
    ...nativeScope,
    currency: 'KRW',
    period,
    poolId: nativeId(806),
    poolRevisionId: nativeId(807),
    poolHash: 'a'.repeat(64),
    allocationRevisionId: nativeId(802),
    allocationHash: 'b'.repeat(64),
    sourceCostLineId: nativeId(808),
    economicEventId: nativeId(805),
    recognitionBasis: 'period_cost',
    original: money('3000000'),
    allocations: [
      { serviceId: nativeId(301), serviceRevisionId: nativeId(302), cost: money('1800000') },
      { serviceId: nativeId(303), serviceRevisionId: nativeId(304), cost: money('900000') },
    ],
    unallocated: money('300000'),
    capacityStatus: 'unknown',
    technicalSloValidated: false,
    realizedSavings: false,
  },
  total: {
    total: money('1800000'),
    recognitionBasis: 'period_cost',
    rows: [
      {
        lineRevisionId: nativeId(804),
        sourceLineKey: 'synthetic-shared-resource',
        economicEventId: nativeId(805),
        cost: money('1800000'),
        includedInTotal: true,
      },
    ],
    completeness: {
      status: 'partial',
      requiredCount: 0,
      resolvedCount: 0,
      missingFields: ['capacity'],
    },
    syntheticDependency: true,
    evidenceLevels: ['assumed'],
    excludedCategories: [],
    unallocated: money('300000'),
    claimEligibility: { boundaryTotal: false, realizedSavings: false },
  },
}
export const sharedPreview: SharedResourceNativePreview = {
  boundary: sharedNative.boundary,
  lines: sharedNative.revision.lines,
  allocation: sharedNative.allocation,
  total: sharedNative.total,
  previewFingerprint: 'c'.repeat(64),
}
export const nativeScenario: ScenarioInput7 = {
  schemaVersion: 7,
  releaseId: 'synthetic-release',
  pricingCondition: 'reserved_1_year',
  periods: [],
  selection: {},
  baselineSelection: {},
  workloadSetId: 'synthetic-native-ui',
  workloads: [],
  tca: {
    ...nativeScope,
    boundaryRevisionId: sharedNative.boundary.id,
    boundaryHash: sharedNative.boundary.payloadHash,
    ledgerRevisionId: sharedNative.revision.id,
    ledgerHash: sharedNative.revision.payloadHash,
    policyVersion: 'tca-recognition/1',
    outcomeDefinitionRevisionId: null,
    outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
  },
}
export const nativeDocument: ResultDocument3 = {
  format: 'ai-cost-dashboard/result',
  version: 3,
  engineVersion: 'tca-1.0.0',
  policyVersion: 'tca-recognition/1',
  scenario: nativeScenario,
  inputHash: 'd'.repeat(64),
  resultHash: 'e'.repeat(64),
  fingerprint: 'f'.repeat(64),
  inputManifest: {
    scenarioHash: 'd'.repeat(64),
    boundaryRevisionId: sharedNative.boundary.id,
    boundaryHash: sharedNative.boundary.payloadHash,
    ledgerRevisionId: sharedNative.revision.id,
    ledgerHash: sharedNative.revision.payloadHash,
    costLineRevisions: [{ id: nativeId(804), hash: 'a'.repeat(64) }],
    evidenceBindings: [],
    outcomeDefinition: null,
    policyVersion: 'tca-recognition/1',
  },
  result: {
    ...sharedNative.total,
    outcome: nativeScenario.tca.outcome,
    unitCost: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED', missingFields: ['outcome'] },
  },
}
export const nativeTcView: TcaEvaluationView = {
  ...nativeScope,
  runId: nativeId(811),
  createdAt: '2026-10-01T00:00:00Z',
  fingerprint: nativeDocument.fingerprint,
  schemaVersion: 3,
  projectionPolicyVersion: 'enterprise-tca-1',
  access: 'available',
  restrictionCodes: [],
  document: nativeDocument,
  sourceWarnings: [],
}
export const nativeTcRecord: TcaEvaluationRecord = {
  ...nativeScope,
  id: nativeTcView.runId,
  createdBy: nativeId(202),
  createdAt: nativeTcView.createdAt,
  document: nativeDocument,
}
