import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionFollowupComparisonDocument } from '@/application/enterprise/dtos/decision-followup-comparison'
import {
  ENTERPRISE_QUANTITY_UNITS,
  ENTERPRISE_RECOGNITION_BASES,
} from '@/domain/enterprise/context'
import { investmentDigest, investmentJson } from './enterprise-investment-schema'
import {
  enterpriseDecimalSchema as dec,
  enterpriseUuidSchema as uuid,
  enterprisePeriodSchema as period,
  enterpriseScopeSchema,
} from './enterprise-context-schema'
import { observationRevisionSchema } from './enterprise-observation-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/),
  text = z.string().min(1).max(200),
  time = z.iso.datetime({ offset: true })
const scope = enterpriseScopeSchema.shape
const basis = z.strictObject({
  ...scope,
  serviceId: uuid,
  period,
  currency: text,
  recognitionBasis: z.enum(ENTERPRISE_RECOGNITION_BASES),
  scopeKey: text,
})
export const decisionFollowupBasisSchema = basis.extend({
  populationId: text,
  cohortId: text,
  cohortBasis: z.enum(['cohort_complete', 'period_operational']),
  definitionRevisionIds: z.array(uuid).max(100),
})
const cost = basis.extend({
  amount: dec,
  complete: z.boolean(),
  populationId: text.optional(),
  cohortId: text.optional(),
  cohortBasis: z.enum(['cohort_complete', 'period_operational']).optional(),
  definitionRevisionIds: z.array(uuid).max(100).optional(),
})
const unknown = z.strictObject({ status: z.literal('unknown'), reasonCode: text })
const coverage = z.strictObject({
  actualAppliedAt: time,
  appliedCount: dec,
  targetCount: dec,
  populationId: text,
  cohortId: text,
  sourceRevisionId: uuid,
  sourceHash: hash,
})
const original = z.strictObject({
  evaluationRunId: uuid,
  fingerprint: hash,
  caseRevisionId: uuid,
  alternativeRevisionId: uuid,
  period,
  cost: cost.nullable(),
})
const observation = observationRevisionSchema.transform((value) => {
  if (value.recordKind !== 'execution_observation') throw new PlatformError('INTEGRITY_VIOLATION')
  return value
})
const outcome = z.union([
  unknown,
  z.strictObject({
    status: z.literal('calculated'),
    planned: dec,
    actual: dec,
    delta: dec,
    unit: z.enum(ENTERPRISE_QUANTITY_UNITS),
    measurementKind: z.enum(['completion', 'draft_acceptance', 'joint_quality_slo']),
    confidence: z.enum(['assumed', 'observed']),
  }),
])
export const decisionFollowupSelectionSchema = z.strictObject({
  redeploymentPlanRevisionId: uuid.nullable().optional(),
  ...scope,
  caseId: uuid,
  decisionRecordId: uuid,
  evaluationRunId: uuid,
  evaluationFingerprint: hash,
  executionPlanRevisionId: uuid,
  executionObservationRevisionId: uuid,
  applicationCoverageRevisionId: uuid.nullable(),
  adjustedPlanLedgerRevisionId: uuid.nullable(),
  actualCostLedgerRevisionId: uuid.nullable(),
  adjustedOutcomeDatasetRevisionId: uuid.nullable(),
  actualOutcomeDatasetRevisionId: uuid.nullable(),
  adjustedLaborDatasetRevisionId: uuid.nullable(),
  actualLaborDatasetRevisionId: uuid.nullable(),
  parentComparisonId: uuid.nullable(),
  producerEventKey: text,
  logicalCommandId: text,
})
const pin = z.strictObject({ id: uuid, payloadHash: hash, kind: text })
const stageMinutes = z.strictObject({
  planned: dec,
  assignment_confirmed: dec,
  executed: dec,
  observed: dec,
})
const redeployment = z.union([
  unknown,
  z.strictObject({
    status: z.literal('calculated'),
    planRevisionId: uuid,
    planPayloadHash: hash,
    operatingRevisionId: uuid,
    operatingPayloadHash: hash,
    actualLaborDatasetRevisionId: uuid,
    unit: z.literal('person_minute'),
    availableMinutes: dec,
    stageMinutes,
    sources: z
      .array(
        z.strictObject({
          capacitySourceId: text,
          roleId: text,
          availableMinutes: dec,
          stageMinutes,
        }),
      )
      .max(10000),
    events: z
      .array(
        z.strictObject({
          eventId: text,
          targetServiceId: uuid,
          targetServiceRevisionId: uuid,
          roleId: text,
          minutes: dec,
          stage: z.enum(['planned', 'assignment_confirmed', 'executed', 'observed']),
          claimBasis: z.enum(['planned', 'synthetic', 'actual']),
          laborDatasetRevisionId: uuid.nullable(),
        }),
      )
      .max(10000),
    syntheticDependency: z.boolean(),
    actualResultStatus: z.enum(['planned_or_synthetic', 'fixed_observation']),
  }),
])
const reference = z.union([
  z.strictObject({ kind: z.literal('public') }),
  z.strictObject({
    kind: z.literal('organization'),
    organizationId: uuid,
    dataKind: z.enum([
      'project',
      'billing',
      'measurement',
      'value',
      'commercial_contract',
      'price_contract',
      'organization_reference',
    ]),
  }),
])
const sample = z.strictObject({
  ...scope,
  serviceId: uuid,
  sourceComparisonId: uuid,
  economicSampleKey: text,
  producerEventKey: text,
  metric: text,
  status: z.enum(['calculated', 'unknown']),
  value: dec.nullable(),
  unit: text,
  period,
  observedAt: time.nullable(),
  generatedAt: time,
  reasonCodes: z.array(text).max(100),
  cohort: z.strictObject({
    populationId: text,
    cohortId: text,
    definitionRevisionIds: z.array(uuid).max(100),
    basis: z.enum(['cohort_complete', 'period_operational']),
    closed: z.boolean(),
    observedUntil: time.nullable(),
  }),
  execution: z.strictObject({
    planId: uuid,
    planRevisionId: uuid,
    observationRevisionId: uuid,
    actualAppliedAt: time.nullable(),
    appliedCount: dec.nullable(),
    targetCount: dec.nullable(),
  }),
  syntheticDependency: z.boolean(),
  sourcePins: z.array(pin).max(10000),
  dataReferences: z.array(reference).max(1000),
})
export const decisionFollowupComparisonSchema = z.strictObject({
  ...scope,
  id: uuid,
  schemaVersion: z.literal(1),
  policyVersion: z.literal('decision-followup-comparison/1'),
  caseId: uuid,
  caseRevisionId: uuid,
  decisionRecordId: uuid,
  evaluationRunId: uuid,
  evaluationFingerprint: hash,
  parentComparisonId: uuid.nullable(),
  selection: decisionFollowupSelectionSchema,
  sourcePins: z.array(pin).max(10000),
  commandHash: hash,
  inputManifestHash: hash,
  payloadHash: hash,
  createdAt: time,
  createdBy: uuid,
  syntheticDependency: z.boolean(),
  result: z.strictObject({
    redeployment: redeployment.optional(),
    policyVersion: z.literal('decision-followup-comparison/1'),
    basis: decisionFollowupBasisSchema,
    originalPlan: original,
    execution: z.strictObject({
      observation,
      planRevisionId: uuid,
      plannedStart: time,
      coverage: coverage.nullable(),
      rollbackAt: time.nullable(),
      appliedRatio: dec.nullable(),
    }),
    cost: z.union([
      unknown.extend({ wholeTca: z.boolean().optional() }),
      z.strictObject({
        status: z.literal('calculated'),
        planned: dec,
        actual: dec,
        delta: dec,
        scopeKey: text,
        currency: text,
        wholeTca: z.boolean(),
      }),
    ]),
    outcome,
    quality: z.union([
      unknown,
      z.strictObject({
        status: z.literal('calculated'),
        planned: dec,
        actual: dec,
        unit: z.literal('ratio'),
        denominator: dec.optional(),
        denominatorBasis: z.literal('expected_population').optional(),
      }),
    ]),
    labor: z.union([
      unknown,
      z.strictObject({
        status: z.literal('calculated'),
        baseline: dec,
        actual: dec,
        saved: dec,
        unit: z.enum(['person_minute', 'person_hour']),
        estimatedValue: z.null(),
        cashSaving: z.null(),
        basis: z.literal('estimated'),
      }),
    ]),
    restrictionCodes: z.array(text).max(100),
    syntheticDependency: z.boolean(),
    claimEligibility: z.strictObject({
      causalEffect: z.literal(false),
      realizedSavings: z.literal(false),
      financeConfirmed: z.literal(false),
    }),
  }),
  samples: z.array(sample).max(10),
})
export function parseDecisionFollowupComparison(raw: unknown): DecisionFollowupComparisonDocument {
  try {
    const value = decisionFollowupComparisonSchema.parse(raw)
    const unsigned = investmentJson(value) as Record<string, unknown>
    delete unsigned.payloadHash
    if (
      investmentDigest(unsigned) !== value.payloadHash ||
      value.caseId !== value.selection.caseId ||
      value.decisionRecordId !== value.selection.decisionRecordId ||
      value.evaluationFingerprint !== value.selection.evaluationFingerprint ||
      value.organizationId !== value.result.basis.organizationId ||
      value.dataMode !== value.result.basis.dataMode ||
      (value.dataMode === 'demo' && !value.syntheticDependency)
    )
      throw Error('integrity')
    return value
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
