import 'server-only'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import {
  enterpriseCostValueSchema as cost,
  enterpriseDecimalSchema as decimal,
  enterprisePeriodSchema as period,
  enterpriseScopeSchema as scope,
  enterpriseUuidSchema as uuid,
  enterpriseProvenanceSchema as provenance,
} from './enterprise-context-schema'
import { decisionCaseRevisionSchema, alternativeRevisionSchema } from './decision-case-schema'
import {
  workloadResultBindingSchema,
  workloadResultMetadataSchema,
} from './workload-result-binding-schema'
import { enterpriseEvidenceRefSchema } from './enterprise-context-schema'
import { evaluateSupplyChainCapacity } from '@/domain/enterprise/supply-chain-capacity'
import { LOSS_DIMENSIONS } from '@/domain/goodput/throughput'
import { rational, roundRational12 } from '@/domain/enterprise/discount-factor'
import { Decimal } from '@/domain/value-objects/decimal'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z.string().min(1).max(200)
const reasons = z.array(text).max(100)
const amount = z.strictObject({ amount: decimal, currency: z.string().regex(/^[A-Z]{3}$/) })
const count = z.string().regex(/^[0-9]{1,200}$/)
export const supplyChainCheckSchema = z.strictObject({
  condition: z.enum(['quality', 'slo', 'capability', 'policy']),
  state: z.enum(['pass', 'fail', 'unknown']),
  basis: z.enum(['documented', 'observed', 'synthetic', 'unknown']),
  reason: z.string().min(1).max(2000),
})
const checks = z.array(supplyChainCheckSchema).max(100)
const applicability = z.enum(['direct', 'related', 'incompatible', 'unknown'])
const quality = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('calculated'),
    value: decimal,
    metric: z.literal('joint_quality_slo_pass_rate'),
    scope: z.literal('measured_subset'),
    confidence: z.enum(['assumed', 'observed']),
  }),
  z.strictObject({ status: z.literal('unknown'), reasonCode: text }),
])
const counts = z
  .strictObject({ evaluated: count, jointPassed: count, missing: count.nullable() })
  .nullable()
const packet = z.strictObject({
  binding: workloadResultBindingSchema.nullable(),
  applicability,
  quality,
  metadata: workloadResultMetadataSchema.nullable(),
  counts,
  checks,
  missingConditions: reasons,
  reasonCodes: reasons,
  provenance,
})
const publicEvidence = z.strictObject({
  id: text,
  sourceKey: text,
  snapshotId: text,
  snapshotHash: hash,
  sourceRecordKey: text,
  metric: text,
  value: decimal.nullable(),
  low: decimal.nullable(),
  high: decimal.nullable(),
  unit: text,
  conditions: z
    .record(text, z.string().min(1).max(2000))
    .refine((v) => Object.keys(v).length <= 32),
  attribution: z.string().min(1).max(2000),
  permittedUses: z.array(text.max(80)).max(16),
})
const sourceRef = z.strictObject({
  sourceId: text,
  sourceRecordKey: text,
  sourceRevision: text,
  payloadHash: hash,
})
const observationContext = z.strictObject({
  ...scope.shape,
  serviceKey: text,
  period,
  populationId: text,
  cohortId: text,
  configurationKey: text,
  definitionKey: text,
  unit: z.enum(['item', 'request']),
})
const observationCost = z.strictObject({
  costScope: z.literal('provided_records_and_declared_components'),
  context: observationContext,
  currency: z.string().regex(/^[A-Z]{3}$/),
  costBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
  valueStatus: z.enum(['calculated', 'partial', 'unknown']),
  knownSubtotal: decimal.nullable(),
  totalCost: decimal.nullable(),
  nativeSubtotals: z
    .array(z.strictObject({ currency: z.string().regex(/^[A-Z]{3}$/), amount: decimal }))
    .max(100),
  jointAccepted: count.nullable(),
  unitCost: decimal.nullable(),
  denominatorReason: text.nullable(),
  reasons,
  reconciliationDelta: decimal.nullable(),
  attribution: z.enum(['complete', 'partial']),
  evidenceKind: z.enum(['synthetic', 'assumed', 'observed']),
  syntheticDependency: z.boolean(),
  sourceRefs: z.array(sourceRef).max(500),
  requiresCurrentAccessCheck: z.literal(true),
})
const futureCash = z.strictObject({
  keep: cost,
  change: cost,
  incrementalOutflow: cost,
  cashSavings: cost,
})
const paymentSubsets = z.strictObject({ initial: cost, transition: cost, dual_operation: cost })
const cash = z.strictObject({
  futureCash,
  paymentSubsets,
  allocatedPeriodCostChange: cost.nullable(),
  syntheticDependency: z.boolean(),
})
const tailUnit = z.enum(['s', 'ms', 'us', 'ns'])
const tailRow = z.strictObject({ rowId: text, rawRowHash: hash })
const tailMetric = z.strictObject({
  kind: z.enum(['ttft', 'itl']),
  statistic: z.literal('p99'),
  value: decimal,
  unit: tailUnit,
  sourceField: text,
  row: tailRow,
})
const tailLimit = z.strictObject({ value: decimal, unit: tailUnit })
const capacityBasis = observationContext.extend({
  definitionRevisionId: uuid,
  definitionHash: hash,
  requirementRevisionId: uuid,
  requirementHash: hash,
  resultBinding: z.strictObject({
    result: workloadResultBindingSchema.shape.result,
    metadataHash: hash.nullable(),
    targetHash: hash,
    applicability,
  }),
  modelKey: text,
  engineKey: text,
  precisionKey: text,
  inputTokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  outputTokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  concurrency: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})
const number = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
export const supplyChainRegisteredGoodputSchema = z
  .strictObject({
    basis: capacityBasis,
    evidenceRef: enterpriseEvidenceRefSchema,
    quantity: decimal.nullable(),
    exactQuantity: z
      .strictObject({
        numerator: z
          .string()
          .regex(/^(0|[1-9][0-9]*)$/)
          .max(120),
        denominator: z
          .string()
          .regex(/^[1-9][0-9]*$/)
          .max(120),
      })
      .optional(),
    representation: z.enum(['per_replica_hour', 'per_replica_period', 'observed_total']),
    jointBasis: z.enum(['direct_joint', 'marginal_only', 'unknown']),
    includedLossDimensions: z.array(z.enum(LOSS_DIMENSIONS)).max(32),
    additionalLosses: z
      .array(
        z.strictObject({ value: decimal, dimensions: z.array(z.enum(LOSS_DIMENSIONS)).max(32) }),
      )
      .max(32),
  })
  .superRefine((value, ctx) => {
    if (!value.exactQuantity) return
    try {
      if (
        value.quantity === null ||
        !Decimal.parse(value.quantity).equals(
          roundRational12(
            rational(
              BigInt(value.exactQuantity.numerator),
              BigInt(value.exactQuantity.denominator),
            ),
          ),
        )
      )
        ctx.addIssue({
          code: 'custom',
          message: '정확한 처리량 분수와 표시 quantity가 같아야 합니다.',
        })
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: '비음수 분자와 양수 분모의 고정 처리량이 필요합니다.',
      })
    }
  })
const supplyChainCapacityInputSchema = z.strictObject({
  basis: capacityBasis,
  demand: decimal,
  hours: decimal,
  deadlineRequirement: z
    .strictObject({ statistic: z.enum(['p95', 'p99', 'maximum']), limitMs: decimal })
    .nullable(),
  alternatives: z
    .array(
      z.strictObject({
        id: text,
        mode: z.enum(['realtime', 'batch', 'flex', 'reserve', 'fallback']),
        checks,
        capacity: z
          .strictObject({
            goodput: supplyChainRegisteredGoodputSchema,
            physicalChipsPerReplica: number.nullable(),
            topologyEvidenceRef: enterpriseEvidenceRefSchema,
            physicalChipIds: z.array(text).max(1000).optional(),
            migSlices: z
              .array(z.strictObject({ physicalChipId: text, sliceId: text, profileKey: text }))
              .max(1000)
              .optional(),
            migSliceCount: number.optional(),
            recipeFits: z.boolean().nullable(),
            rentalChipBundle: number,
            minimumCommittedChips: number,
            minimumRentalHours: decimal,
            allocatedPhysicalChips: number.nullable(),
            allocationEvidenceRef: enterpriseEvidenceRefSchema.nullable(),
            allocationContext: observationContext.nullable(),
          })
          .nullable(),
        deadline: z
          .strictObject({
            basis: capacityBasis,
            evidenceRef: enterpriseEvidenceRefSchema,
            statistic: z.enum(['p95', 'p99', 'maximum', 'mean', 'median']),
            valueMs: decimal.nullable(),
            coverage: z.enum(['complete_lifecycle', 'next_attempt_only', 'unknown']),
          })
          .nullable(),
        technicalTail: z
          .strictObject({
            basis: capacityBasis,
            row: tailRow.extend({ ttftP99: tailMetric.nullable(), itlP99: tailMetric.nullable() }),
            limits: z.strictObject({ ttft: tailLimit, itl: tailLimit }),
          })
          .nullable(),
        failureDomainKeys: z.array(text).max(100),
        reserveFailureDomainKeys: z.array(text).max(100),
      }),
    )
    .min(1)
    .max(100),
})
const tailCheckEvidence = z.strictObject({
  kind: z.enum(['ttft', 'itl']),
  row: tailRow,
  sourceField: text.nullable(),
  measured: z
    .strictObject({ statistic: z.literal('p99'), value: decimal, unit: tailUnit })
    .nullable(),
  limit: z.strictObject({ value: decimal, unit: tailUnit }),
})
const tailCheck = z.discriminatedUnion('status', [
  tailCheckEvidence.extend({
    status: z.literal('satisfied'),
    reasonCode: z.literal('P99_WITHIN_LIMIT'),
  }),
  tailCheckEvidence.extend({
    status: z.literal('violated'),
    reasonCode: z.literal('P99_LIMIT_EXCEEDED'),
  }),
  tailCheckEvidence.extend({
    status: z.literal('undetermined'),
    reasonCode: z.literal('P99_MISSING'),
  }),
])
const state = z.enum(['pass', 'fail', 'unknown', 'not_applicable'])
const capacityRow = z.strictObject({
  id: text,
  mode: z.enum(['realtime', 'batch', 'flex', 'reserve', 'fallback']),
  eligibility: z.enum(['eligible', 'excluded', 'pending_validation']),
  executionEligible: z.boolean(),
  sizing: z.strictObject({
    status: z.enum(['calculated', 'unknown', 'not_applicable']),
    reasonCode: text.nullable(),
    physicalChipsPerReplica: decimal.nullable(),
    requiredReplicas: decimal.nullable(),
    requiredPhysicalChips: decimal.nullable(),
    provisionedPhysicalChips: decimal.nullable(),
    billableHours: decimal.nullable(),
  }),
  allocation: z.strictObject({
    state,
    allocatedPhysicalChips: decimal.nullable(),
    shortfallPhysicalChips: decimal.nullable(),
  }),
  deadline: z.strictObject({ state, reasonCode: text }),
  technicalTail: z
    .strictObject({
      engineVersion: z.literal('goodput-tail-latency-v1'),
      status: z.enum(['satisfied', 'violated', 'undetermined']),
      row: tailRow,
      checks: z.strictObject({ ttft: tailCheck, itl: tailCheck }),
    })
    .nullable(),
  technicalTailState: state,
  recovery: z.strictObject({
    independence: z.literal('not_established'),
    commonFailureDomains: z.array(text).max(100),
  }),
})
const capacityEvaluation = z
  .strictObject({
    requiresCurrentAccessCheck: z.literal(true),
    inputManifest: supplyChainCapacityInputSchema,
    alternatives: z.array(capacityRow).max(100),
  })
  .superRefine((value, ctx) => {
    try {
      if (canonicalJson(evaluateSupplyChainCapacity(value.inputManifest)) !== canonicalJson(value))
        ctx.addIssue({
          code: 'custom',
          message: '고정 recipe·배정·지연 입력의 capacity 재현이 필요합니다.',
        })
    } catch {
      ctx.addIssue({ code: 'custom', message: 'capacity 고정 입력이 유효하지 않습니다.' })
    }
  })
const capacity = z
  .array(
    z.strictObject({
      scenarioId: uuid,
      alternativeRevisionId: uuid,
      sourceRef: enterpriseEvidenceRefSchema,
      sourceHash: hash,
      evaluation: capacityEvaluation,
      costs: observationCost.nullable(),
    }),
  )
  .max(16)
  .superRefine((values, ctx) => {
    if (
      new Set(values.map((v) => v.scenarioId)).size !== values.length ||
      values.some(
        (v) =>
          v.evaluation.alternatives.length !== 1 ||
          v.evaluation.alternatives[0]?.id !== v.alternativeRevisionId,
      )
    )
      ctx.addIssue({
        code: 'custom',
        message: '중복 없는 등록 시나리오와 해당 대안 하나의 평가가 필요합니다.',
      })
  })
  .nullable()

export const supplyChainCanonicalInputSchema = z.strictObject({
  contractVersion: z.literal('token-supply-chain/1'),
  caseRevision: decisionCaseRevisionSchema,
  alternatives: z.array(alternativeRevisionSchema.transform(alternativeToDto)).min(2).max(100),
  evidence: z.array(z.strictObject({ alternativeRevisionId: uuid, checks })).max(100),
  publicEvidence: z.array(publicEvidence).max(256),
  observationCosts: z
    .array(z.strictObject({ alternativeRevisionId: uuid, value: observationCost }))
    .max(100),
  registeredResults: z.array(z.strictObject({ alternativeRevisionId: uuid, packet })).max(100),
  capacity,
  contractCash: cash.nullable(),
})

export const supplyChainComparisonSchema = z
  .strictObject({
    format: z.literal('ai-cost-dashboard/token-supply-chain-comparison'),
    version: z.literal(1),
    engineVersion: z.literal('token-supply-chain/1'),
    context: z.strictObject({
      ...scope.shape,
      caseId: uuid,
      caseRevisionId: uuid,
      period,
      currency: z.string().regex(/^[A-Z]{3}$/),
      costBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
    }),
    sourceManifest: z.strictObject({
      caseRevisionId: uuid,
      casePayloadHash: hash,
      alternatives: z
        .array(z.strictObject({ id: uuid, payloadHash: hash }))
        .min(2)
        .max(100),
      publicEvidence: z.array(publicEvidence).max(256),
      resultBindings: z
        .array(
          z.strictObject({
            alternativeRevisionId: uuid,
            binding: workloadResultBindingSchema.nullable(),
          }),
        )
        .max(100),
      observationSources: z
        .array(
          z.strictObject({ alternativeRevisionId: uuid, sourceRefs: z.array(sourceRef).max(500) }),
        )
        .max(100),
      capacity,
    }),
    sourceManifestHash: hash,
    projectionHash: hash,
    availability: z.enum(['ready', 'partial']),
    syntheticDependency: z.boolean(),
    selectionRecommended: z.literal(false),
    requiresCurrentAccessCheck: z.literal(true),
    publicEvidence: z.array(publicEvidence).max(256),
    rows: z
      .array(
        z.strictObject({
          alternativeRevisionId: uuid,
          name: z.string().min(1).max(100),
          cost,
          costCoverage: z.enum(['direct_only', 'full_tca', 'unknown']),
          providedCosts: observationCost.nullable(),
          quality: quality.nullable(),
          resultBinding: workloadResultBindingSchema.nullable(),
          counts,
          checks,
          requiredConstraints: z
            .array(
              z.strictObject({
                constraintId: uuid,
                kind: z.enum(['budget', 'human_minutes', 'quality', 'response_time_ms']),
                status: z.enum(['satisfied', 'violated', 'undetermined']),
                required: z.boolean(),
              }),
            )
            .max(1000),
          eligibility: z.enum(['eligible', 'excluded', 'pending_validation']),
          executionEligible: z.boolean(),
          unitCost: amount.extend({ unit: z.enum(['item', 'request']) }).nullable(),
          rank: z.number().int().positive().nullable(),
          missingEvidence: z.array(text).max(1000),
          capacity: z
            .array(
              z.strictObject({
                scenarioId: uuid,
                evaluation: capacityRow,
                costs: observationCost.nullable(),
                sourceRef: enterpriseEvidenceRefSchema,
                sourceHash: hash,
              }),
            )
            .max(16),
        }),
      )
      .min(2)
      .max(100),
    capacity,
    contractCash: cash.extend({ realizedSavings: z.literal(false) }).nullable(),
    actions: z.strictObject({
      freezeForReview: z.literal(true),
      selectionRequiresCurrentRecheck: z.literal(true),
    }),
  })
  .superRefine((value, ctx) => {
    const sha = (raw: unknown) => createHash('sha256').update(canonicalJson(raw)).digest('hex')
    const { projectionHash, ...body } = value
    if (
      sha(value.sourceManifest) !== value.sourceManifestHash ||
      sha(body) !== projectionHash ||
      value.context.caseRevisionId !== value.sourceManifest.caseRevisionId ||
      canonicalJson(value.publicEvidence) !== canonicalJson(value.sourceManifest.publicEvidence) ||
      canonicalJson(value.capacity) !== canonicalJson(value.sourceManifest.capacity) ||
      new Set(value.rows.map((v) => v.alternativeRevisionId)).size !== value.rows.length ||
      canonicalJson(value.rows.map((v) => v.alternativeRevisionId)) !==
        canonicalJson(value.sourceManifest.alternatives.map((v) => v.id))
    )
      ctx.addIssue({
        code: 'custom',
        message: '동일 고정 안건·행·원천·projection hash가 필요합니다.',
      })
  })
