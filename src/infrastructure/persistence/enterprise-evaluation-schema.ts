import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionEvaluationDocument } from '@/application/enterprise/dtos/decision-evaluation'
import { PlatformError } from '@/application/platform/platform-errors'
import { ENTERPRISE_DECISION_ENGINE_VERSION } from '@/domain/enterprise/decision-evaluation'
import {
  enterpriseCostValueSchema,
  enterpriseDecimalSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'
import { decisionTargetSchema, fixedEvaluationRunRefSchema } from './decision-case-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const strings = z.array(z.string().min(1).max(200)).max(10000)
export const decisionInputManifestSchema = z.strictObject({
  engineVersion: z.literal(ENTERPRISE_DECISION_ENGINE_VERSION),
  caseRevisionId: enterpriseUuidSchema,
  casePayloadHash: hash,
  baselineAlternativeRevisionId: enterpriseUuidSchema,
  alternativeRevisions: z
    .array(
      z.strictObject({
        id: enterpriseUuidSchema,
        payloadHash: hash,
        components: z
          .array(
            z.strictObject({
              id: enterpriseUuidSchema,
              target: decisionTargetSchema.nullable(),
              execution: fixedEvaluationRunRefSchema.nullable(),
              economicEventIds: z.array(enterpriseUuidSchema).max(10000),
            }),
          )
          .max(1000),
      }),
    )
    .min(1)
    .max(1000),
  outcomeDefinitionRevisionId: enterpriseUuidSchema.nullable(),
  requirementRevisionId: enterpriseUuidSchema.nullable(),
  costBoundaryRevisionId: enterpriseUuidSchema.nullable(),
  reviewPolicyRevisionId: enterpriseUuidSchema.nullable(),
})
export const decisionAlternativeResultSchema = z.strictObject({
  alternativeRevisionId: enterpriseUuidSchema,
  costs: z.strictObject({
    cash: enterpriseCostValueSchema,
    period_cost: enterpriseCostValueSchema,
    commitment: enterpriseCostValueSchema,
    incremental: enterpriseCostValueSchema,
    avoidable: enterpriseCostValueSchema,
  }),
  totalCost: enterpriseCostValueSchema,
  totalCostScope: z.enum(['full_tca', 'direct_only', 'unknown']),
  humanMinutes: enterpriseDecimalSchema.nullable(),
  knownPartialHumanMinutes: enterpriseDecimalSchema,
  unitCost: enterpriseCostValueSchema,
  comparability: z.strictObject({
    status: z.enum(['exact', 'assumed', 'different', 'unknown']),
    differences: strings,
  }),
  completeness: z.strictObject({ status: z.enum(['complete', 'partial']), missingFields: strings }),
  constraintResults: z
    .array(
      z.strictObject({
        constraintId: enterpriseUuidSchema,
        status: z.enum(['satisfied', 'violated', 'undetermined']),
        required: z.boolean(),
      }),
    )
    .max(1000),
  claimEligibility: z.strictObject({
    directCostComparison: z.boolean(),
    fullTca: z.boolean(),
    realizedRoi: z.literal(false),
  }),
})

export const enterpriseDecisionEvaluationDocumentSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-evaluation'),
  version: z.literal(1),
  engineVersion: z.literal(ENTERPRISE_DECISION_ENGINE_VERSION),
  fingerprint: hash,
  inputManifestHash: hash,
  resultHash: hash,
  result: z.strictObject({
    ...enterpriseScopeSchema.shape,
    syntheticDependency: z.boolean(),
    inputManifest: decisionInputManifestSchema,
    alternativeResults: z.array(decisionAlternativeResultSchema).min(1).max(1000),
    completeness: z.enum(['complete', 'partial']),
  }),
})

const sha256 = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')

/** 고정 전사 입력과 결과의 정확한 해시를 검사한다. 별도 형식 reader는 호출하지 않는다. */
export function parseEnterpriseDecisionEvaluationDocument(
  raw: unknown,
): DecisionEvaluationDocument {
  const parsed = enterpriseDecisionEvaluationDocumentSchema.safeParse(raw)
  if (!parsed.success)
    throw new PlatformError(
      'INTEGRITY_VIOLATION',
      '전사 평가 문서의 형식·엔진·구조가 유효하지 않습니다.',
    )
  const document = parsed.data
  const refs = document.result.inputManifest.alternativeRevisions
  const ids = refs.map((ref) => ref.id.toLowerCase())
  if (
    new Set(ids).size !== ids.length ||
    !ids.includes(document.result.inputManifest.baselineAlternativeRevisionId.toLowerCase()) ||
    ids.length !== document.result.alternativeResults.length ||
    ids.some(
      (id, index) =>
        id !== document.result.alternativeResults[index]?.alternativeRevisionId.toLowerCase(),
    ) ||
    sha256(document.result.inputManifest) !== document.inputManifestHash ||
    sha256(document.result) !== document.resultHash ||
    sha256({
      engineVersion: document.engineVersion,
      inputManifestHash: document.inputManifestHash,
      resultHash: document.resultHash,
    }) !== document.fingerprint
  )
    throw new PlatformError(
      'INTEGRITY_VIOLATION',
      '고정 평가의 입력·결과·fingerprint가 일치하지 않습니다.',
    )
  return document
}
