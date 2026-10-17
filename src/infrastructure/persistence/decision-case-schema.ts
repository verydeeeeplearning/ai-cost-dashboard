import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import {
  assertDecisionCaseRevision,
  assertDecisionRecord,
  type DecisionCaseRevision,
} from '@/domain/enterprise/decision-case'
import {
  assertAlternativeRevision,
  type AlternativeRevision,
  type AlternativeComponent,
  type EnterpriseEconomicCostLine,
} from '@/domain/enterprise/alternative'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  enterpriseCostValueSchema,
  enterpriseDecimalSchema,
  enterpriseEvidenceRefSchema,
  enterprisePeriodSchema,
  enterpriseProvenanceSchema,
  enterpriseQuantitySchema,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'
import { businessServiceSchema } from './business-service-schema'
import { workloadResultBindingSchema } from './workload-result-binding-schema'
import { publicEvidenceTransferSchema } from './public-evidence-selection-schema'

function domainCheck<T>(assert: (value: T) => void) {
  return (value: T, ctx: z.RefinementCtx): void => {
    try {
      assert(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 개정입니다.',
      })
    }
  }
}

const moneyDto = (money: Money) => ({ amount: money.amount.toString(), currency: money.currency })
function costDto(cost: CostValue): EnterpriseCostValueDto {
  if (cost.status === 'calculated') return { status: 'calculated', value: moneyDto(cost.value) }
  if (cost.status === 'not_applicable')
    return { status: 'not_applicable', reasonCode: cost.reasonCode }
  return {
    status: 'unknown',
    reasonCode: cost.reasonCode,
    missingFields: [...cost.missingFields],
    ...(cost.knownPartial === undefined ? {} : { knownPartial: moneyDto(cost.knownPartial) }),
  }
}

const domainCostSchema = z
  .preprocess((raw) => {
    if (raw === null || typeof raw !== 'object') return raw
    const cost = raw as Record<string, unknown>
    return {
      ...cost,
      ...(cost.value instanceof Money ? { value: moneyDto(cost.value) } : {}),
      ...(cost.knownPartial instanceof Money ? { knownPartial: moneyDto(cost.knownPartial) } : {}),
    }
  }, enterpriseCostValueSchema)
  .transform((cost): CostValue => {
    const amount = (value: { amount: string; currency: string }) =>
      Money.of(Decimal.parse(value.amount), value.currency)
    return cost.status === 'calculated'
      ? calculatedCost(amount(cost.value))
      : cost.status === 'not_applicable'
        ? notApplicableCost(cost.reasonCode)
        : unknownCost(
            cost.reasonCode,
            cost.missingFields,
            cost.knownPartial === undefined ? undefined : amount(cost.knownPartial),
          )
  })

export const decisionTargetSchema = z.discriminatedUnion('type', [
  z.strictObject({
    ...enterpriseScopeSchema.shape,
    type: z.literal('service'),
    serviceId: enterpriseUuidSchema,
    serviceRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    ...enterpriseScopeSchema.shape,
    type: z.literal('resource'),
    resourceId: enterpriseUuidSchema,
    resourceRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    ...enterpriseScopeSchema.shape,
    type: z.literal('contract'),
    contractId: enterpriseUuidSchema,
    contractRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    ...enterpriseScopeSchema.shape,
    type: z.literal('portfolio'),
    portfolioId: enterpriseUuidSchema,
    portfolioRevisionId: enterpriseUuidSchema,
  }),
])
export const decisionConstraintSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.enum(['budget', 'human_minutes', 'quality']),
    threshold: enterpriseDecimalSchema,
    operator: z.enum(['lte', 'gte']),
    required: z.boolean(),
    costScope: z.enum(['full_tca', 'direct_only']).optional(),
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('response_time_ms'),
    statistic: z.enum(['p95', 'p99', 'maximum']),
    threshold: enterpriseDecimalSchema,
    operator: z.literal('lte'),
    required: z.boolean(),
  }),
])
export const alternativeResponseTimeSchema = z.strictObject({
  valueMs: enterpriseDecimalSchema,
  statistic: z.enum(['p95', 'p99', 'maximum', 'mean', 'median']),
  coverage: z.enum(['complete_lifecycle', 'next_attempt_only', 'unknown']),
})

export const fixedEvaluationRunRefSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('calculation_run'),
    calculationRunId: enterpriseUuidSchema,
    scenarioRevisionId: enterpriseUuidSchema,
    classificationBindingRevisionIds: z.array(enterpriseUuidSchema).max(1000).optional(),
    resultHash: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.strictObject({
    kind: z.literal('economic_evaluation_run'),
    economicEvaluationRunId: enterpriseUuidSchema,
    resultHash: z.string().regex(/^[a-f0-9]{64}$/),
  }),
])
export const decisionCaseSchema = businessServiceSchema
export const decisionRecordSchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    id: enterpriseUuidSchema,
    caseRevisionId: enterpriseUuidSchema,
    evaluationRunId: enterpriseUuidSchema,
    evaluationContractVersion: z.literal('token-supply-chain/1').optional(),
    selectionType: z.enum(['select', 'defer', 'reject']),
    selectedAlternativeRevisionId: enterpriseUuidSchema.nullable(),
    reason: z.string().min(1).max(2000),
    conditions: z.array(z.string().min(1).max(1000)).max(1000),
    recordedAt: z.string(),
    recordedBy: enterpriseUuidSchema,
    supersedesRecordId: enterpriseUuidSchema.nullable(),
  })
  .superRefine(
    domainCheck((value) =>
      assertDecisionRecord(value, {
        ...value,
        alternativeRevisionIds:
          value.selectedAlternativeRevisionId === null ? [] : [value.selectedAlternativeRevisionId],
        // 이 codec은 사건 구조만 검사합니다. 실제 적격 행은 저장 repository에서 대사합니다.
        ...(value.evaluationContractVersion === undefined
          ? {}
          : {
              executionEligibleAlternativeRevisionIds:
                value.selectedAlternativeRevisionId === null
                  ? []
                  : [value.selectedAlternativeRevisionId],
            }),
      }),
    ),
  )
export const decisionCaseRevisionSchema = z
  .strictObject({
    ...enterpriseRevisionSchema.shape,
    ...enterpriseScopeSchema.shape,
    schemaVersion: z.literal(1),
    name: z.string().min(1).max(100),
    purpose: z.string().min(1).max(2000),
    decisionType: z.enum([
      'operating_model',
      'provider',
      'resource',
      'contract',
      'portfolio',
      'demand',
      'investment',
      'termination',
    ]),
    ownerRole: z.string().min(1).max(200),
    state: z.enum(['draft', 'reviewing', 'closed']),
    targets: z.array(decisionTargetSchema).max(1000),
    baselineAlternativeRevisionId: enterpriseUuidSchema.nullable(),
    alternativeRevisionIds: z.array(enterpriseUuidSchema).max(1000),
    period: enterprisePeriodSchema,
    currency: z.string().regex(/^[A-Z]{3}$/),
    costBasis: z.enum(['cash', 'period_cost']),
    outcomeDefinitionRevisionId: enterpriseUuidSchema.nullable(),
    requirementRevisionId: enterpriseUuidSchema.nullable(),
    costBoundaryRevisionId: enterpriseUuidSchema.nullable(),
    deadline: z.string().nullable(),
    reviewPolicyRevisionId: enterpriseUuidSchema.nullable(),
    constraints: z.array(decisionConstraintSchema).max(1000),
  })
  .superRefine(domainCheck(assertDecisionCaseRevision))

const outcomeSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('calculated'),
    quantity: enterpriseQuantitySchema,
    definitionRevisionId: enterpriseUuidSchema,
    cohortComplete: z.boolean(),
    measurementKind: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
    confidence: z.enum(['assumed', 'observed']),
  }),
  z.strictObject({
    status: z.enum(['unknown', 'not_applicable']),
    reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
  }),
])
const economicCostLineSchema = z.strictObject({
  id: enterpriseUuidSchema,
  economicEventId: enterpriseUuidSchema,
  sourceLineKey: z.string().min(1).max(200),
  recognitionBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
  period: enterprisePeriodSchema,
  inclusion: z.enum(['included', 'excluded', 'unknown']),
  exclusionReason: z.string().max(200).nullable(),
  includedInEconomicEventId: enterpriseUuidSchema.nullable(),
  cost: domainCostSchema,
  provenance: enterpriseProvenanceSchema,
})
const componentSchema = z.strictObject({
  id: enterpriseUuidSchema,
  target: decisionTargetSchema.nullable(),
  execution: fixedEvaluationRunRefSchema.nullable(),
  period: enterprisePeriodSchema,
  humanMinutes: enterpriseDecimalSchema.nullable(),
  appliedEffectRefs: z
    .array(
      z.strictObject({
        effectId: z.string().min(1).max(200),
        appliedBy: z.enum(['engine', 'ledger', 'operating_model']),
      }),
    )
    .max(1000),
  costLines: z.array(economicCostLineSchema).max(10000),
})
export const alternativeRevisionSchema = z
  .strictObject({
    ...enterpriseRevisionSchema.shape,
    ...enterpriseScopeSchema.shape,
    schemaVersion: z.literal(1),
    caseRevisionId: enterpriseUuidSchema,
    name: z.string().min(1).max(100),
    changeType: z.enum([
      'status_quo',
      'human',
      'saas',
      'api',
      'managed',
      'self_hosted',
      'hybrid',
      'reduce',
      'terminate',
      'defer',
    ]),
    period: enterprisePeriodSchema,
    currency: z.string().regex(/^[A-Z]{3}$/),
    outcomeDefinitionRevisionId: enterpriseUuidSchema.nullable(),
    requirementRevisionId: enterpriseUuidSchema.nullable(),
    costCoverage: z.enum(['direct_only', 'full_tca', 'unknown']),
    missingCostFields: z.array(z.string().min(1).max(200)).max(1000),
    qualityRatio: enterpriseDecimalSchema.nullable(),
    responseTime: alternativeResponseTimeSchema.optional(),
    outcome: outcomeSchema,
    components: z.array(componentSchema).max(1000),
    assumptions: z
      .array(
        z.strictObject({
          field: z.string().min(1).max(200),
          statement: z.string().min(1).max(2000),
        }),
      )
      .max(1000),
    evidence: z.array(enterpriseEvidenceRefSchema).max(1000),
    syntheticDependency: z.boolean(),
    workloadResultBindings: z.array(workloadResultBindingSchema).max(100).optional(),
    publicEvidenceTransfer: publicEvidenceTransferSchema.optional(),
  })
  .superRefine(domainCheck(assertAlternativeRevision))

export type AlternativeRevisionJson = Omit<AlternativeRevision, 'components'> & {
  readonly components: readonly (Omit<AlternativeComponent, 'costLines'> & {
    readonly costLines: readonly (Omit<EnterpriseEconomicCostLine, 'cost'> & {
      readonly cost: EnterpriseCostValueDto
    })[]
  })[]
}

/** Money를 문자열 DTO로 변환한 뒤 저장과 해시 생성에 사용한다. */
export function serializeAlternativeRevision(
  revision: AlternativeRevision,
): AlternativeRevisionJson {
  return {
    ...revision,
    components: revision.components.map((component) => ({
      ...component,
      costLines: component.costLines.map((line) => ({ ...line, cost: costDto(line.cost) })),
    })),
  }
}
function revisionHash(value: { readonly payloadHash: string }): string {
  return createHash('sha256')
    .update(
      canonicalJson(
        Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'payloadHash')),
      ),
    )
    .digest('hex')
}
export function computeDecisionCaseRevisionHash(revision: DecisionCaseRevision): string {
  return revisionHash(decisionCaseRevisionSchema.parse(revision))
}
export function computeAlternativeRevisionHash(revision: AlternativeRevision): string {
  return revisionHash(serializeAlternativeRevision(alternativeRevisionSchema.parse(revision)))
}
