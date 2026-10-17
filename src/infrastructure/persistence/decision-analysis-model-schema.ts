import { decisionRolePhaseBindingSchema } from './decision-role-phase-binding-schema'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertDecisionDemandModel,
  type DecisionDemandModel,
} from '@/domain/enterprise/decision-sensitivity-economics'
import {
  prepareDecisionEstimation,
  type DecisionEstimationPolicy,
} from '@/domain/enterprise/decision-estimation-policy'
import {
  DECISION_ANALYSIS_MODEL_POLICY,
  DECISION_ANALYSIS_LABOR_MODEL_POLICY,
  DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY,
  type DecisionAnalysisModel,
} from '@/domain/enterprise/decision-analysis-model'
import {
  enterpriseScopeSchema as scope,
  enterprisePeriodSchema as period,
  enterpriseQuantitySchema as quantity,
  enterpriseUuidSchema as uuid,
  enterpriseDecimalSchema as decimal,
  enterpriseRevisionRefSchema as revisionRef,
} from './enterprise-context-schema'
import { operatingAssistedFieldsSchema } from './enterprise-operating-schema'
import {
  decisionAnalysisLaborBasisSchema,
  decisionAnalysisLaborSelectionSchema,
} from './decision-analysis-labor-schema'
import {
  investmentMoneySchema as money,
  investmentCashEventSchema as cashEvent,
  resourcePoolRevisionSchema,
  resourceUsageRevisionSchema,
} from './enterprise-investment-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/),
  text = z.string().min(1).max(2000)
export const decisionAnalysisModelSelectionSchema = z.strictObject({
  scope,
  caseId: uuid,
  caseRevisionId: uuid,
  evaluationRunId: uuid,
  alternatives: z
    .array(
      z.strictObject({
        alternativeRevisionId: uuid,
        operatingRevisionId: uuid.nullable(),
        inputPriceRevisionId: text.nullable(),
        outputPriceRevisionId: text.nullable(),
      }),
    )
    .min(2)
    .max(16),
  fxRevisionId: text.nullable(),
  temporalPolicy: z.literal('snapshot_reference'),
  demandDomain: z.strictObject({ min: decimal, max: decimal }),
  demandMultiplier: decimal,
  laborSelections: z.array(decisionAnalysisLaborSelectionSchema).min(1).max(64).optional(),
  rolePhaseBindings: z.array(decisionRolePhaseBindingSchema).min(1).max(16).optional(),
})
const discount = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('periodic_discrete'),
    version: z.literal(1),
    rate: decimal.nullable(),
    allowNegativeRate: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('dated_effective_annual'),
    version: z.literal(1),
    rate: decimal.nullable(),
    allowNegativeRate: z.boolean(),
    originDate: text,
    dayCount: z.literal('actual_365_fixed'),
    timeZone: z.literal('UTC'),
  }),
])
const cash = z.strictObject({
  ...scope.shape,
  currency: text,
  reviewPeriod: period,
  baselineRevision: revisionRef,
  cashBasis: z.enum(['nominal', 'real']),
  rateBasis: z.enum(['nominal', 'real']),
  operatingCostsIncluded: z.boolean(),
  flows: z
    .array(cashEvent.safeExtend({ periodIndex: z.number().int().nonnegative().optional() }))
    .max(128),
  policy: discount,
})
const operating = z.strictObject({
  id: text,
  assumptions: operatingAssistedFieldsSchema.safeExtend({ scope }),
  inputPricePerMillion: money,
  outputPricePerMillion: money,
  humanPricePerMinute: money,
  additionalCost: money,
})
const capacity = z.union([
  z.enum(['unknown', 'not_applicable']),
  z.strictObject({
    pool: resourcePoolRevisionSchema,
    usage: resourceUsageRevisionSchema.omit({ quantity: true }),
  }),
])
export const decisionDemandModelSchema = z
  .strictObject({
    ...scope.shape,
    syntheticDependency: z.boolean(),
    axisUnit: text,
    demandMultiplier: decimal,
    template: z.strictObject({
      demand: quantity,
      exchangeRate: decimal,
      sourceCurrency: text,
      reportCurrency: text,
    }),
    segments: z
      .array(
        z.strictObject({
          id: text,
          min: decimal,
          max: decimal,
          includeMin: z.boolean(),
          includeMax: z.boolean(),
          alternatives: z
            .array(
              z.strictObject({
                id: text,
                operating: operating.nullable(),
                fixedCash: cash.nullable(),
                capacity,
                laborBasis: decisionAnalysisLaborBasisSchema.optional(),
                roleLaborBases: z.array(decisionAnalysisLaborBasisSchema).min(1).max(4).optional(),
                rolePhaseBinding: decisionRolePhaseBindingSchema.optional(),
              }),
            )
            .min(2)
            .max(16),
        }),
      )
      .min(1)
      .max(32),
  })
  .superRefine((v, c) => {
    try {
      assertDecisionDemandModel(v)
    } catch (e) {
      c.addIssue({ code: 'custom', message: e instanceof Error ? e.message : '모델 오류' })
    }
  }) satisfies z.ZodType<DecisionDemandModel>
const basis = z.strictObject({
  kind: z.enum(['scenario_range', 'source_range', 'statistical_interval']),
  referenceId: text,
  referenceHash: hash,
  sourceRef: text,
  sampleSize: z.number().int().positive().optional(),
  method: text.optional(),
  confidenceLevel: decimal.optional(),
  populationId: text.optional(),
})
export const decisionEstimationPolicySchema = z
  .strictObject({
    ...scope.shape,
    id: text,
    contentHash: hash,
    syntheticDependency: z.boolean(),
    period,
    currency: text,
    costScope: z.enum(['direct_only', 'full_tca']),
    baselineAlternativeId: text,
    alternativeIds: z.array(text).min(2).max(16),
    parameters: z
      .array(
        z.strictObject({
          id: text,
          label: text,
          unit: text,
          reason: text,
          values: z.strictObject({
            low: decimal.nullable(),
            base: decimal.nullable(),
            high: decimal.nullable(),
          }),
          validDomain: z.strictObject({ min: decimal.nullable(), max: decimal.nullable() }),
          basis: basis.nullable(),
        }),
      )
      .max(32),
    scenarios: z
      .array(
        z.strictObject({
          id: text,
          selections: z.record(z.string(), z.enum(['low', 'base', 'high'])),
        }),
      )
      .min(1)
      .max(100),
    couplingRules: z
      .array(
        z.strictObject({
          id: text,
          parameterIds: z.array(text),
          allowedTuples: z.array(z.array(z.enum(['low', 'base', 'high']))),
        }),
      )
      .max(100),
    checks: z
      .array(
        z.strictObject({
          id: text,
          question: text,
          ownerRole: text,
          method: text,
          parameterIds: z.array(text),
          mandatory: z.boolean(),
          category: z.enum(['cost_input', 'quality', 'security', 'capacity', 'other']),
          resolution: z.enum([
            'satisfied',
            'violated',
            'unconfirmed',
            'not_applicable',
            'restricted',
          ]),
          effort: z.strictObject({ days: decimal.nullable(), cost: decimal.nullable() }),
        }),
      )
      .max(200),
  })
  .superRefine((v, c) => {
    try {
      prepareDecisionEstimation(v)
    } catch (e) {
      c.addIssue({ code: 'custom', message: e instanceof Error ? e.message : '정책 오류' })
    }
  }) satisfies z.ZodType<DecisionEstimationPolicy>
export const decisionAnalysisModelSchema = z.strictObject({
  ...scope.shape,
  format: z.literal('ai-cost-dashboard/decision-analysis-model'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  id: uuid,
  createdAt: z.iso.datetime({ offset: true }),
  createdBy: uuid,
  selection: decisionAnalysisModelSelectionSchema,
  evaluationFingerprint: hash,
  sourcePins: z
    .array(
      z.strictObject({
        kind: z.enum([
          'operating',
          'alternative',
          'public_price',
          'public_fx',
          'public_labor',
          'role_phase_binding',
        ]),
        id: text,
        hash,
      }),
    )
    .min(1)
    .max(100),
  publicSnapshotHash: hash,
  publicConversion: z.strictObject({
    quotedCurrency: text,
    reportCurrency: text,
    fixedRate: decimal,
    appliedTo: z.literal('token_prices_only'),
    applicationCount: z.union([z.literal(0), z.literal(1)]),
    roundingPolicy: z.literal('decimal12_half_even'),
    prices: z
      .array(
        z.strictObject({
          id: text,
          originalRate: decimal,
          unitQuantity: decimal,
          currency: text,
          convertedPerMillion: decimal,
        }),
      )
      .max(32),
  }),
  publicSources: z
    .array(
      z.strictObject({
        revisionId: text,
        sourceRevisionId: uuid,
        publisher: text,
        sourceLocation: text,
        attribution: text,
        licenseEvidenceLocation: text,
        licenseLocation: text,
        licenseName: text,
        observedAt: text,
        retrievedAt: text,
        effectivePeriod: z.null(),
        excludedCostComponents: z.array(text),
        restrictions: z.array(text),
      }),
    )
    .min(1)
    .max(32),
  modelPolicy: z.enum([
    DECISION_ANALYSIS_MODEL_POLICY,
    DECISION_ANALYSIS_LABOR_MODEL_POLICY,
    DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY,
  ]),
  model: decisionDemandModelSchema,
  policy: decisionEstimationPolicySchema,
  sourceManifestHash: hash,
  payloadHash: hash,
}) satisfies z.ZodType<DecisionAnalysisModel>
export function decisionAnalysisModelHash(value: unknown) {
  return createHash('sha256')
    .update(canonicalJson(operatingToJson(value)))
    .digest('hex')
}
export function decisionAnalysisModelManifest(
  value: Pick<
    DecisionAnalysisModel,
    | 'selection'
    | 'evaluationFingerprint'
    | 'sourcePins'
    | 'publicSnapshotHash'
    | 'publicSources'
    | 'publicConversion'
    | 'modelPolicy'
    | 'model'
    | 'policy'
  >,
) {
  return {
    selection: value.selection,
    evaluationFingerprint: value.evaluationFingerprint,
    sourcePins: value.sourcePins,
    publicSnapshotHash: value.publicSnapshotHash,
    publicSources: value.publicSources,
    publicConversion: value.publicConversion,
    modelPolicy: value.modelPolicy,
    model: value.model,
    policy: value.policy,
  }
}
export function parseDecisionAnalysisModel(raw: unknown): DecisionAnalysisModel {
  const parsed = decisionAnalysisModelSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const v = parsed.data,
    { payloadHash, ...payload } = v
  const selections = v.selection.laborSelections ?? []
  const labor = v.model.segments.flatMap((segment) =>
    segment.alternatives.flatMap(
      (alternative) =>
        alternative.roleLaborBases ?? (alternative.laborBasis ? [alternative.laborBasis] : []),
    ),
  )
  if (
    v.version !== 3 &&
    (v.selection.rolePhaseBindings !== undefined ||
      selections.some((selection) => selection.phases !== undefined) ||
      v.model.segments.some((segment) =>
        segment.alternatives.some(
          (alternative) =>
            alternative.roleLaborBases !== undefined || alternative.rolePhaseBinding !== undefined,
        ),
      ))
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    v.version !== (v.selection.rolePhaseBindings?.length ? 3 : selections.length ? 2 : 1) ||
    v.modelPolicy !==
      (v.selection.rolePhaseBindings?.length
        ? DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY
        : selections.length
          ? DECISION_ANALYSIS_LABOR_MODEL_POLICY
          : DECISION_ANALYSIS_MODEL_POLICY) ||
    new Set(selections.map((selection) => `${selection.alternativeRevisionId}:${selection.roleId}`))
      .size !== selections.length ||
    labor.length !== selections.length * v.model.segments.length ||
    labor.some((basis) => {
      const { pinHash, ...body } = basis
      return (
        decisionAnalysisModelHash({
          policyVersion: 'decision-analysis-public-labor/1',
          ...body,
        }) !== pinHash ||
        canonicalJson(
          selections.find(
            (selection) =>
              selection.alternativeRevisionId === basis.selection.alternativeRevisionId &&
              selection.roleId === basis.selection.roleId,
          ),
        ) !== canonicalJson(basis.selection) ||
        basis.sourceRevisionId !== basis.source.sourceRevisionId ||
        basis.reference.contentHash !== basis.selection.reference.normalizedHash ||
        basis.source.normalizedHash !== basis.reference.contentHash
      )
    })
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    decisionAnalysisModelHash(payload) !== payloadHash ||
    decisionAnalysisModelHash(decisionAnalysisModelManifest(v)) !== v.sourceManifestHash ||
    v.selection.scope.organizationId !== v.organizationId ||
    v.selection.scope.dataMode !== v.dataMode ||
    v.model.organizationId !== v.organizationId ||
    v.model.dataMode !== v.dataMode ||
    v.policy.organizationId !== v.organizationId ||
    v.policy.dataMode !== v.dataMode
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return v
}
