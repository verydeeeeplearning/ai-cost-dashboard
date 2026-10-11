import 'server-only'
import { z } from 'zod'
import type { PortfolioConstraint } from '@/domain/enterprise/portfolio'
import type { PortfolioConstraintManifest } from '@/domain/enterprise/portfolio-evaluation'
import type {
  PortfolioEvaluationDocument,
  LegacyPortfolioEvaluationDocument,
  CurrentPortfolioEvaluationDocument,
} from '@/application/enterprise/dtos/portfolio-evaluation'
import { PORTFOLIO_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/portfolio-engine-artifact'
import {
  enterpriseCostValueSchema,
  enterpriseDecimalSchema,
  enterprisePeriodSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'
import { alternativeRevisionSchema } from './decision-case-schema'
import {
  investmentCurrencySchema,
  investmentDigest,
  investmentHashSchema,
  portfolioChoiceSchema,
  portfolioConstraintSchema,
} from './enterprise-investment-schema'

// 해시에 들어가는 제약 Money만 문자열 DTO로 고정합니다.
const constraint = portfolioConstraintSchema.transform(
  (value: PortfolioConstraint): PortfolioConstraintManifest =>
    value.kind === 'cash' || value.kind === 'period_cost' || value.kind === 'commitment'
      ? {
          ...value,
          limit:
            value.limit === null
              ? null
              : { amount: value.limit.amount.toString(), currency: value.limit.currency },
        }
      : value,
)
const status = z.enum(['feasible', 'violated', 'unknown'])
const ref = z.strictObject({ id: enterpriseUuidSchema, payloadHash: investmentHashSchema })
const result = z.strictObject({
  ...enterpriseScopeSchema.shape,
  inputManifest: z.strictObject({
    engineVersion: z.literal('enterprise-portfolio-1.0.0'),
    portfolioRevisionId: enterpriseUuidSchema,
    portfolioPayloadHash: investmentHashSchema,
    baselineRevisionId: enterpriseUuidSchema.nullable(),
    period: enterprisePeriodSchema,
    currency: investmentCurrencySchema,
    constraints: z.array(constraint).max(1000),
    choices: z
      .array(portfolioChoiceSchema.extend({ alternativePayloadHash: investmentHashSchema }))
      .max(1000),
    resourceRevisions: z.array(ref).max(1000),
    usageRevisions: z.array(ref).max(10000),
  }),
  syntheticDependency: z.boolean(),
  costs: z.strictObject({
    cash: enterpriseCostValueSchema,
    period_cost: enterpriseCostValueSchema,
    commitment: enterpriseCostValueSchema,
    incremental: enterpriseCostValueSchema,
    avoidable: enterpriseCostValueSchema,
  }),
  costScope: z.enum(['full_tca', 'direct_only', 'unknown']),
  humanMinutesByRole: z.record(z.string().min(1).max(200), enterpriseDecimalSchema.nullable()),
  outcomes: z
    .array(
      z.strictObject({
        choiceId: enterpriseUuidSchema,
        outcome: alternativeRevisionSchema.shape.outcome,
      }),
    )
    .max(1000),
  sourceEconomicEventIds: z.array(enterpriseUuidSchema).max(10000),
  constraints: z
    .array(
      z.strictObject({
        id: enterpriseUuidSchema,
        status,
        reasonCode: z.string().max(200).nullable(),
      }),
    )
    .max(10000),
  status,
  missingDependencyChoiceIds: z.array(enterpriseUuidSchema).max(1000),
  claimEligibility: z.strictObject({
    optimal: z.literal(false),
    organizationUnitCost: z.literal(false),
    technicalSloValidated: z.literal(false),
    realizedRoi: z.literal(false),
  }),
})
const legacyPortfolioEvaluationDocumentSchema = z
  .strictObject({
    format: z.literal('ai-cost-dashboard/portfolio-evaluation'),
    version: z.literal(1),
    engineVersion: z.literal('enterprise-portfolio-1.0.0'),
    inputManifestHash: investmentHashSchema,
    resultHash: investmentHashSchema,
    fingerprint: investmentHashSchema,
    result,
  })
  .superRefine((value, context) => {
    const inputManifestHash = investmentDigest(value.result.inputManifest),
      resultHash = investmentDigest(value.result),
      fingerprint = investmentDigest({
        engineVersion: value.engineVersion,
        inputManifestHash,
        resultHash,
      })
    if (
      value.inputManifestHash !== inputManifestHash ||
      value.resultHash !== resultHash ||
      value.fingerprint !== fingerprint
    )
      context.addIssue({ code: 'custom', message: '고정 조합 평가의 해시가 일치하지 않습니다.' })
  }) satisfies z.ZodType<LegacyPortfolioEvaluationDocument>
const overlay = z.strictObject({
  ...enterpriseScopeSchema.shape,
  choiceId: enterpriseUuidSchema,
  alternativeRevisionId: enterpriseUuidSchema,
  alternativePayloadHash: investmentHashSchema,
  evaluationRunId: enterpriseUuidSchema,
  evaluationFingerprint: investmentHashSchema,
  inputManifestHash: investmentHashSchema,
  resultHash: investmentHashSchema,
  engineArtifactHash: investmentHashSchema,
  period: enterprisePeriodSchema,
  currency: investmentCurrencySchema,
  recognitionBasis: z.enum(['cash', 'period_cost']),
  costScope: z.enum(['full_tca', 'direct_only', 'unknown']),
  cost: enterpriseCostValueSchema,
  syntheticDependency: z.boolean(),
  tcaInputs: z
    .array(
      z.strictObject({
        alternativeRevisionId: enterpriseUuidSchema,
        runId: enterpriseUuidSchema,
        fingerprint: investmentHashSchema,
        inputHash: investmentHashSchema,
        resultHash: investmentHashSchema,
        engineVersion: z.string().min(1),
        engineArtifactHash: investmentHashSchema.nullable(),
        policyVersion: z.string().min(1),
        boundaryRevisionId: enterpriseUuidSchema,
        boundaryHash: investmentHashSchema,
        ledgerRevisionId: enterpriseUuidSchema,
        ledgerHash: investmentHashSchema,
        economicEventIds: z.array(enterpriseUuidSchema).max(10000),
        includedInEconomicEventIds: z.array(enterpriseUuidSchema).max(10000),
      }),
    )
    .max(100),
})
const currentPortfolioEvaluationDocumentSchema = z
  .strictObject({
    format: z.literal('ai-cost-dashboard/portfolio-evaluation'),
    version: z.literal(2),
    engineVersion: z.literal('enterprise-portfolio-2.0.0'),
    engineArtifactHash: investmentHashSchema,
    inputManifestHash: investmentHashSchema,
    resultHash: investmentHashSchema,
    fingerprint: investmentHashSchema,
    result: result.extend({
      inputManifest: result.shape.inputManifest.extend({
        engineVersion: z.literal('enterprise-portfolio-2.0.0'),
        engineArtifactHash: investmentHashSchema,
        workflowCostOverlays: z.array(overlay).max(1000),
      }),
    }),
  })
  .superRefine((value, context) => {
    const inputManifestHash = investmentDigest(value.result.inputManifest)
    const resultHash = investmentDigest(value.result)
    const fingerprint = investmentDigest({
      engineVersion: value.engineVersion,
      engineArtifactHash: value.engineArtifactHash,
      inputManifestHash,
      resultHash,
    })
    if (
      value.engineArtifactHash !== PORTFOLIO_ENGINE_ARTIFACT_HASH ||
      value.result.inputManifest.engineArtifactHash !== value.engineArtifactHash ||
      value.inputManifestHash !== inputManifestHash ||
      value.resultHash !== resultHash ||
      value.fingerprint !== fingerprint
    )
      context.addIssue({
        code: 'custom',
        message: '고정 조합 v2의 원본 엔진·입력·결과 hash가 일치해야 합니다.',
      })
  }) satisfies z.ZodType<CurrentPortfolioEvaluationDocument>
export const portfolioEvaluationDocumentSchema = z.union([
  legacyPortfolioEvaluationDocumentSchema,
  currentPortfolioEvaluationDocumentSchema,
]) satisfies z.ZodType<PortfolioEvaluationDocument>
export function parsePortfolioEvaluationDocument(value: unknown): PortfolioEvaluationDocument {
  return portfolioEvaluationDocumentSchema.parse(value)
}
