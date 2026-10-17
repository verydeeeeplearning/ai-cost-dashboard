import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { CostLedgerIdentity } from '@/application/tca/ports/cost-ledger-repository'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
} from '@/domain/enterprise/context'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import {
  assertCostBoundaryRevision,
  TCA_CATEGORIES,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import { assertCostLineRevision, type CostLineRevision } from '@/domain/tca/cost-line'
import {
  DECISION_MODEL_COST_POLICY,
  DECISION_MODEL_LABOR_COST_POLICY,
  DECISION_MODEL_ROLE_LABOR_COST_POLICY,
  DECISION_MODEL_COST_ROW_KINDS,
} from '@/domain/tca/decision-model-cost-source'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { calculatedCost, unknownCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import { unitChargeLineSchema } from './tca-unit-charge-schema'
import {
  enterpriseScopeSchema,
  enterpriseRevisionSchema,
  enterpriseUuidSchema,
  enterprisePeriodSchema,
  enterpriseDecimalSchema,
  enterpriseCostValueSchema,
  enterpriseEvidenceRefSchema,
  enterpriseProvenanceSchema,
} from './enterprise-context-schema'

function check<T>(assertion: (value: T) => void) {
  return (value: T, ctx: z.RefinementCtx): void => {
    try {
      assertion(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 비용 자료입니다.',
      })
    }
  }
}
const metadata = {
  ...enterpriseRevisionSchema.shape,
  ...enterpriseScopeSchema.shape,
  schemaVersion: z.literal(1),
}
const moneySchema = z.strictObject({
  amount: enterpriseDecimalSchema,
  currency: z.string().refine(isCurrencyCode),
})
const money = (value: z.infer<typeof moneySchema>) =>
  Money.of(Decimal.parse(value.amount), value.currency)
const costSchema = enterpriseCostValueSchema.transform((value) =>
  value.status === 'calculated'
    ? calculatedCost(money(value.value))
    : value.status === 'unknown'
      ? unknownCost(
          value.reasonCode,
          value.missingFields,
          value.knownPartial === undefined ? undefined : money(value.knownPartial),
        )
      : notApplicableCost(value.reasonCode),
)

export const costLedgerIdentitySchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    id: enterpriseUuidSchema,
    currentRevisionId: enterpriseUuidSchema.nullable(),
    generation: z.number().int().nonnegative(),
    createdAt: z.string(),
    updatedAt: z.string(),
    createdBy: enterpriseUuidSchema,
  })
  .superRefine(
    check((value: CostLedgerIdentity) => {
      assertEnterpriseScope(value)
      assertEnterpriseUuid(value.id)
      assertEnterpriseTimestamp(value.createdAt, 'createdAt')
      assertEnterpriseTimestamp(value.updatedAt, 'updatedAt')
      assertEnterpriseUuid(value.createdBy)
      if (
        (value.currentRevisionId === null) !== (value.generation === 0) ||
        Date.parse(value.updatedAt) < Date.parse(value.createdAt)
      )
        throw new Error('원장 head와 생성·갱신 시각이 일치해야 합니다.')
    }),
  )

export const costBoundaryRevisionSchema = z
  .strictObject({
    ...metadata,
    target: z.discriminatedUnion('type', [
      z.strictObject({
        type: z.literal('service'),
        serviceId: enterpriseUuidSchema,
        serviceRevisionId: enterpriseUuidSchema,
      }),
      z.strictObject({
        type: z.literal('project'),
        projectId: enterpriseUuidSchema,
        workloadIds: z.array(enterpriseUuidSchema).max(10000),
      }),
    ]),
    period: enterprisePeriodSchema,
    reportingCurrency: z.string().refine(isCurrencyCode),
    recognitionBasis: z.enum(['nominal_cash', 'period_cost']),
    taxonomyVersion: z.literal('tca-taxonomy/1'),
    taxPolicy: z.enum(['exclude', 'include_nonrecoverable', 'reported']),
    fxPolicyRevisionId: enterpriseUuidSchema.nullable(),
    allocationPolicyRevisionId: enterpriseUuidSchema.nullable(),
    categoryScope: z
      .array(
        z.strictObject({
          categoryId: z.enum(TCA_CATEGORIES),
          status: z.enum(['included', 'excluded', 'not_applicable', 'unknown']),
          reason: z.string().max(2000).nullable(),
          ownerRole: z.string().min(1).max(200),
        }),
      )
      .max(TCA_CATEGORIES.length),
    expectedInputs: z
      .array(
        z.strictObject({
          key: z.string().min(1).max(200),
          categoryId: z.enum(TCA_CATEGORIES),
          required: z.boolean(),
        }),
      )
      .max(10000),
  })
  .superRefine(check(assertCostBoundaryRevision))

const factCostPinSchema = z.strictObject({
  sourceId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/),
  sourceRecordKey: z.string().min(1).max(512),
  sourceRevision: z.string().min(1).max(512),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
})
const fixedHash = z.string().regex(/^[a-f0-9]{64}$/)
export const decisionModelCostSourceSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-model-cost-source'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  model: z.strictObject({
    id: enterpriseUuidSchema,
    hash: fixedHash,
    sourceManifestHash: fixedHash,
  }),
  sourceEvaluation: z.strictObject({ id: enterpriseUuidSchema, fingerprint: fixedHash }),
  case: z.strictObject({ id: enterpriseUuidSchema, revisionId: enterpriseUuidSchema }),
  alternativeRevisionId: enterpriseUuidSchema,
  projectionPolicyVersion: z.enum([
    DECISION_MODEL_COST_POLICY,
    DECISION_MODEL_LABOR_COST_POLICY,
    DECISION_MODEL_ROLE_LABOR_COST_POLICY,
  ]),
  analysisEngineArtifactHash: fixedHash,
  projectionHash: fixedHash,
  rowKind: z.enum(DECISION_MODEL_COST_ROW_KINDS),
  baseDemand: z.strictObject({
    value: enterpriseDecimalSchema,
    multiplier: enterpriseDecimalSchema,
    total: enterpriseDecimalSchema,
    unit: z.enum(['item', 'request']),
    populationId: z.string().min(1).max(200),
  }),
  costScope: z.literal('direct_only'),
  recognitionBasis: z.literal('period_cost'),
  purpose: z.literal('conditional_operating_estimate'),
  fixedCostClassification: z
    .strictObject({
      categoryId: z.enum(TCA_CATEGORIES),
      policyVersion: z.string().min(1).max(200),
      reason: z.string().min(1).max(2000),
      evidence: enterpriseEvidenceRefSchema,
    })
    .nullable(),
})
export const costLineRevisionSchema = z
  .strictObject({
    ...metadata,
    schemaVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    sourceDecisionModel: decisionModelCostSourceSchema.optional(),
    sourceDecisionFact: z
      .strictObject({
        policyVersion: z.enum(['decision-fact-costs/1', 'decision-fact-costs/2']),
        inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
        fact: factCostPinSchema.extend({ recordId: enterpriseUuidSchema }),
        mapping: z.strictObject({
          revisionId: enterpriseUuidSchema,
          payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
        }),
        dependencies: z
          .array(factCostPinSchema.extend({ recordId: enterpriseUuidSchema }))
          .max(1000),
        history: z.array(factCostPinSchema).min(1).max(256),
        limitations: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/)).max(100),
        reconciliation: z
          .strictObject({
            policyVersion: z.literal('decision-cost-reconciliation/1'),
            inputs: z
              .array(
                z.strictObject({
                  fact: factCostPinSchema.extend({ recordId: enterpriseUuidSchema }),
                  mapping: z.strictObject({
                    revisionId: enterpriseUuidSchema,
                    payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
                  }),
                  history: z.array(factCostPinSchema).min(1).max(256),
                  limitations: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/)).max(100),
                }),
              )
              .min(1)
              .max(256),
            resultHash: z.string().regex(/^[a-f0-9]{64}$/),
          })
          .optional(),
      })
      .optional(),
    unitCharge: unitChargeLineSchema.optional(),
    boundaryRevisionId: enterpriseUuidSchema,
    economicEventId: enterpriseUuidSchema,
    sourceLineKey: z.string().min(1).max(200),
    categoryId: z.enum(TCA_CATEGORIES),
    legacyComponent: z.enum(['compute', 'software', 'facility', 'personnel', 'maintenance']),
    tags: z.array(z.string().min(1).max(2000)).max(1000),
    origin: z.enum([
      'engine_projection',
      'public_rate_estimate',
      'organization_record',
      'manual_assumption',
    ]),
    provenance: enterpriseProvenanceSchema,
    evidenceLevel: z.enum(['observed', 'reported', 'reference', 'assumed', 'mixed']),
    chargeType: z.enum(['charge', 'tax', 'credit', 'refund', 'adjustment']),
    originalAmount: costSchema,
    fx: z
      .strictObject({
        revisionId: enterpriseUuidSchema,
        fromCurrency: z.string().refine(isCurrencyCode),
        toCurrency: z.string().refine(isCurrencyCode),
        rate: enterpriseDecimalSchema,
      })
      .nullable(),
    quantity: z
      .strictObject({ value: enterpriseDecimalSchema, unit: z.string().min(1).max(200) })
      .nullable(),
    rate: moneySchema.transform(money).nullable(),
    rateUnitQuantity: enterpriseDecimalSchema.nullable(),
    servicePeriod: enterprisePeriodSchema,
    cashDate: z.string().nullable(),
    recognitionPolicy: z.enum(['as_reported', 'calendar_days', 'equal_months']),
    recurrence: z.enum(['one_time', 'recurring', 'metered']),
    inclusion: z.enum([
      'separate',
      'included_in_other',
      'allocation_decomposition',
      'excluded',
      'unresolved',
    ]),
    includedInLineId: enterpriseUuidSchema.nullable(),
    scope: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('unallocated') }),
      z.strictObject({
        kind: z.literal('direct_workload'),
        projectWorkloadId: enterpriseUuidSchema,
      }),
      z.strictObject({
        kind: z.literal('shared_pool'),
        resourceId: enterpriseUuidSchema,
        resourceRevisionId: enterpriseUuidSchema,
      }),
    ]),
    ownerRole: z.string().min(1).max(200),
    taxRecoverable: z.boolean().nullable(),
    sourceProjection: z
      .strictObject({
        projectionId: enterpriseUuidSchema,
        rowKey: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .optional(),
    evidence: z.array(enterpriseEvidenceRefSchema).max(1000),
    assumptions: z.array(z.string().min(1).max(2000)).max(1000),
  })
  .superRefine(check(assertCostLineRevision))

export const costLedgerRevisionSchema = z
  .strictObject({
    ...metadata,
    boundaryRevisionId: enterpriseUuidSchema,
    lines: z.array(costLineRevisionSchema).max(10000),
  })
  .superRefine(check((value: CostLedgerRevision) => assertEnterpriseRevision(value)))

export type TcaRevision = CostBoundaryRevision | CostLineRevision | CostLedgerRevision

/** Money와 Decimal은 JSON의 10진 문자열 형식으로 저장하며 추가 속성은 엄격 파서가 거부한다. */
export function toTcaRevisionPayload(revision: TcaRevision): Record<string, unknown> {
  return JSON.parse(JSON.stringify(revision)) as Record<string, unknown>
}

/** payloadHash만 제외한 typed payload다. 배열·원천 Decimal 문자열의 순서와 의미를 보존한다. */
export function computeTcaRevisionHash(revision: TcaRevision): string {
  const wire = toTcaRevisionPayload(revision)
  const parsed =
    'target' in wire
      ? costBoundaryRevisionSchema.parse(wire)
      : 'lines' in wire
        ? costLedgerRevisionSchema.parse(wire)
        : costLineRevisionSchema.parse(wire)
  const payload = Object.fromEntries(
    Object.entries(toTcaRevisionPayload(parsed)).filter(([key]) => key !== 'payloadHash'),
  )
  return createHash('sha256').update(canonicalJson(payload)).digest('hex')
}

/** 도메인의 Money 값은 저장 형식으로 변환한 뒤 엄격하게 파싱한다. */
export function parseTcaRevision<T extends TcaRevision>(
  value: T,
  schema: { parse: (input: unknown) => T },
): T {
  return schema.parse(toTcaRevisionPayload(value))
}
