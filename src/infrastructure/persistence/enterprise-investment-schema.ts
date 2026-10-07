import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import {
  assertResourcePoolRevision,
  type ResourcePoolRevision,
} from '@/domain/enterprise/resource-pool'
import {
  assertCommercialContractRevision,
  type CommercialContractRevision,
} from '@/domain/enterprise/commercial-contract'
import { assertPortfolioRevision, type PortfolioRevision } from '@/domain/enterprise/portfolio'
import { assertProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'
import {
  enterpriseDecimalSchema,
  enterpriseEvidenceRefSchema,
  enterprisePeriodSchema,
  enterpriseQuantitySchema,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'
import { alternativeRevisionSchema } from './decision-case-schema'

const metadata = {
  ...enterpriseScopeSchema.shape,
  ...enterpriseRevisionSchema.shape,
  schemaVersion: z.literal(1),
}
export const investmentCurrencySchema = z.string().refine(isCurrencyCode)
export const investmentHashSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const investmentMoneySchema = z
  .preprocess(
    (value) =>
      value instanceof Money
        ? { amount: value.amount.toString(), currency: value.currency }
        : value,
    z.strictObject({ amount: enterpriseDecimalSchema, currency: investmentCurrencySchema }),
  )
  .transform((value) => Money.of(parseEnterpriseDecimal(value.amount), value.currency))
const check =
  <T>(assertion: (value: T) => void) =>
  (value: T, context: z.RefinementCtx) => {
    try {
      assertion(value)
    } catch {
      context.addIssue({
        code: 'custom',
        message: '고정 개정의 값·범위·참조 관계를 확인해야 합니다.',
      })
    }
  }
const line = alternativeRevisionSchema.shape.components.element.shape.costLines.element
export const resourcePoolRevisionSchema = z
  .strictObject({
    ...metadata,
    name: z.string().min(1).max(200),
    lifecycle: z.enum(['planned', 'available', 'retired']),
    kind: z.enum(['gpu', 'api_commitment', 'software', 'support']),
    period: enterprisePeriodSchema,
    unit: enterpriseQuantitySchema.shape.unit,
    populationId: z.string().min(1).max(200),
    capacity: enterpriseQuantitySchema.nullable(),
    currency: investmentCurrencySchema,
    costLines: z.array(line).max(10000),
  })
  .superRefine(check(assertResourcePoolRevision)) satisfies z.ZodType<ResourcePoolRevision>
export const resourceUsageRevisionSchema = z.strictObject({
  ...metadata,
  poolRevisionId: enterpriseUuidSchema,
  serviceRevisionId: enterpriseUuidSchema,
  sourceUsageId: enterpriseUuidSchema,
  kind: z.enum(['demand', 'reservation', 'actual']),
  quantity: enterpriseQuantitySchema,
})
export const resourceUsageSourceSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  poolRevisionId: enterpriseUuidSchema,
  serviceId: enterpriseUuidSchema,
  serviceRevisionId: enterpriseUuidSchema,
  kind: z.enum(['demand', 'reservation', 'actual']),
  quantity: enterpriseQuantitySchema,
  measurementDatasetRevisionId: enterpriseUuidSchema.nullable(),
  datumBasis: z.enum(['assumed', 'observed']),
  completeness: z.enum(['complete', 'partial']),
  syntheticDependency: z.boolean(),
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
})
export const resourceAllocationRevisionSchema = z.strictObject({
  ...metadata,
  poolRevisionId: enterpriseUuidSchema,
  sourceCostLineId: enterpriseUuidSchema,
  policy: z.strictObject({
    kind: z.enum(['fixed_ratio', 'weighted']),
    minorUnit: enterpriseDecimalSchema,
  }),
  recipients: z
    .array(
      z.strictObject({ serviceRevisionId: enterpriseUuidSchema, weight: enterpriseDecimalSchema }),
    )
    .max(1000),
})
export const investmentCashEventSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: z.string().min(1).max(200),
  at: z.string(),
  amount: investmentMoneySchema,
  kind: z.enum(['payment', 'refund', 'sale', 'operating_net']),
  paymentStatus: z.enum(['paid', 'due']),
  confidence: z.enum(['hypothesis', 'confirmed']),
  originRevision: z.strictObject({
    entityId: enterpriseUuidSchema,
    revisionId: enterpriseUuidSchema,
  }),
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
})
export const commercialContractRevisionSchema = z
  .strictObject({
    ...metadata,
    name: z.string().min(1).max(200),
    counterparty: z.string().min(1).max(200),
    status: z.enum(['hypothesis', 'quote', 'executed']),
    currency: investmentCurrencySchema,
    effectivePeriod: enterprisePeriodSchema,
    publicPriceReleaseId: z.string().min(1).max(200).nullable(),
    executedAt: z.string().nullable(),
    renewalNoticeAt: z.string().nullable(),
    renewalNoticeTimeZone: z.string().nullable(),
    termination: z.enum(['non_cancellable', 'cancellable', 'unknown']),
    recognitionPolicyRevisionId: enterpriseUuidSchema.nullable(),
    paymentEvents: z.array(investmentCashEventSchema).max(10000),
    evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
  })
  .superRefine(
    check(assertCommercialContractRevision),
  ) satisfies z.ZodType<CommercialContractRevision>
export const portfolioChoiceSchema = z.strictObject({
  id: enterpriseUuidSchema,
  caseRevisionId: enterpriseUuidSchema,
  alternativeRevisionId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  evaluationFingerprint: investmentHashSchema,
  startsAt: z.string(),
  readyAt: z.string().nullable(),
  scale: enterpriseDecimalSchema,
  laborRoleId: z.string().min(1).max(200),
  required: z.boolean(),
  dependsOnChoiceIds: z.array(enterpriseUuidSchema).max(1000),
  exclusiveGroupId: z.string().min(1).max(200).nullable(),
  resourceUsageRevisionIds: z.array(enterpriseUuidSchema).max(1000),
})
const budgetBasis = z.enum(['cash', 'period_cost', 'commitment'])
export const portfolioConstraintSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('cash'),
    period: enterprisePeriodSchema,
    limit: investmentMoneySchema.nullable(),
    costScope: z.enum(['full_tca', 'direct_only']).optional(),
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('period_cost'),
    period: enterprisePeriodSchema,
    limit: investmentMoneySchema.nullable(),
    costScope: z.enum(['full_tca', 'direct_only']).optional(),
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('commitment'),
    period: enterprisePeriodSchema,
    limit: investmentMoneySchema.nullable(),
    costScope: z.enum(['full_tca', 'direct_only']).optional(),
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('human_minutes'),
    period: enterprisePeriodSchema,
    roleId: z.string().min(1).max(200),
    limit: enterpriseDecimalSchema.nullable(),
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('capacity'),
    poolRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    id: enterpriseUuidSchema,
    kind: z.literal('quality'),
    choiceId: enterpriseUuidSchema,
    minimumRatio: enterpriseDecimalSchema.nullable(),
  }),
])
export const portfolioRevisionSchema = z
  .strictObject({
    ...metadata,
    name: z.string().min(1).max(200),
    purpose: z.string().min(1).max(2000),
    period: enterprisePeriodSchema,
    currency: investmentCurrencySchema,
    baselineRevisionId: enterpriseUuidSchema.nullable(),
    choices: z.array(portfolioChoiceSchema).max(1000),
    selectedChoiceIds: z.array(enterpriseUuidSchema).max(1000),
    resourcePoolRevisionIds: z.array(enterpriseUuidSchema).max(1000),
    constraints: z.array(portfolioConstraintSchema).max(1000),
  })
  .superRefine(check(assertPortfolioRevision)) satisfies z.ZodType<PortfolioRevision>
export const portfolioDecisionRecordSchema = z.strictObject({
  disposition: z.enum(['selected', 'deferred', 'validation_requested']).optional(),
  followUpConditions: z.array(z.string().min(1).max(1000)).max(100).optional(),
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  portfolioRevisionId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  fingerprint: investmentHashSchema,
  selectedChoiceIds: z.array(enterpriseUuidSchema).max(1000),
  reason: z.string().min(1).max(2000),
  recordedAt: z.string(),
  recordedBy: enterpriseUuidSchema,
  supersedesRecordId: enterpriseUuidSchema.nullable(),
})
export const portfolioAuthorizationSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  portfolioRevisionId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  fingerprint: investmentHashSchema,
  period: enterprisePeriodSchema,
  budgetBasis,
  limit: investmentMoneySchema,
  reason: z.string().min(1).max(2000),
  conditions: z.array(z.string().min(1).max(1000)).max(1000),
  approvedAt: z.string(),
  approvedBy: enterpriseUuidSchema,
  supersedesAuthorizationId: enterpriseUuidSchema.nullable(),
})
export const fixedProjectBaselineSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  projectId: enterpriseUuidSchema,
  status: z.enum(['approved', 'superseded', 'withdrawn']),
  amount: investmentMoneySchema,
  period: enterprisePeriodSchema,
  budgetBasis,
})
export const budgetCommitmentLinkSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  allocationId: enterpriseUuidSchema,
  authorizationId: enterpriseUuidSchema,
  portfolioRevisionId: enterpriseUuidSchema,
  amount: investmentMoneySchema,
  period: enterprisePeriodSchema,
  budgetBasis,
  status: z.enum(['reserved', 'linked', 'released', 'superseded']),
  baseline: fixedProjectBaselineSchema.nullable(),
  supersedesLinkId: enterpriseUuidSchema.nullable(),
})
export const projectBaselineMappingRevisionSchema = z
  .strictObject({
    ...metadata,
    baselineId: enterpriseUuidSchema,
    projectId: enterpriseUuidSchema,
    sourceSnapshotHash: investmentHashSchema,
    selectedPeriodIds: z.array(z.string().min(1).max(200)).min(1).max(1000),
    period: enterprisePeriodSchema,
    budgetBasis,
    interpretation: z.string().min(1).max(2000),
    evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
  })
  .superRefine(check(assertProjectBaselineMappingRevision))

/** Money만 문자열 DTO로 바꿉니다. 자유 JSON 필드나 유형 추론을 추가하지 않습니다. */
export function investmentJson(value: unknown): unknown {
  if (value instanceof Money) return { amount: value.amount.toString(), currency: value.currency }
  if (Array.isArray(value)) return value.map(investmentJson)
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [key, investmentJson(field)]),
    )
  return value
}
export function computeInvestmentRevisionHash(value: { readonly payloadHash: string }): string {
  return createHash('sha256')
    .update(
      canonicalJson(
        investmentJson(
          Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'payloadHash')),
        ),
      ),
    )
    .digest('hex')
}
export function investmentDigest(value: unknown): string {
  return createHash('sha256')
    .update(canonicalJson(investmentJson(value)))
    .digest('hex')
}
export type InvestmentPoolRevisionJson = z.input<typeof resourcePoolRevisionSchema>
export type InvestmentPortfolioRevisionJson = z.input<typeof portfolioRevisionSchema>
export type InvestmentContractRevisionJson = z.input<typeof commercialContractRevisionSchema>
