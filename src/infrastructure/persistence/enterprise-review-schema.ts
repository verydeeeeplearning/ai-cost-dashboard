import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { parsePortfolioEvaluationDocument } from './enterprise-portfolio-evaluation-schema'
import { parseEnterpriseDecisionEvaluationDocument } from './enterprise-evaluation-schema'
import { parseDecisionWorkflowEvaluation } from './decision-workflow-evaluation-schema'
import { parseSupplyChainEvaluation } from './supply-chain-evaluation-schema'
import { parseTcaResultDocument } from './tca-result-schema'
import { economicEvaluationResult1Schema } from './economic-evaluation-schema'
import { z } from 'zod'
import { assertEnterprisePeriod } from '@/domain/enterprise/context'
import {
  ENTERPRISE_REVIEW_TARGETS,
  ENTERPRISE_REVIEW_STATUSES,
  ENTERPRISE_REVIEW_REPORT_KINDS,
} from '@/application/enterprise/dtos/enterprise-reviews'
import { enterpriseUuidSchema, enterpriseDataModeSchema } from './enterprise-context-schema'
export const enterpriseReviewPeriodSchema = z
  .strictObject({ start: z.string(), end: z.string(), timeZone: z.string().min(1).max(100) })
  .superRefine((v, c) => {
    try {
      assertEnterprisePeriod(v)
    } catch {
      c.addIssue({ code: 'custom', message: '유효한 동일 시간대 기간이 필요합니다.' })
    }
  })
export const enterpriseReviewFilterSchema = z.strictObject({
  period: enterpriseReviewPeriodSchema.nullable().default(null),
  targetKind: z.enum(ENTERPRISE_REVIEW_TARGETS).nullable().default(null),
  status: z.enum(ENTERPRISE_REVIEW_STATUSES).nullable().default(null),
  search: z.string().trim().max(200).default(''),
  limit: z.number().int().min(1).max(100).default(20),
  sort: z.literal('created_desc_id_asc').default('created_desc_id_asc'),
})
export const enterpriseReviewCursorPayloadSchema = z.strictObject({
  version: z.literal(1),
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
  actorUserId: enterpriseUuidSchema,
  filterHash: z.string().regex(/^[a-f0-9]{64}$/),
  sort: z.literal('created_desc_id_asc'),
  asOf: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  after: z.strictObject({
    createdAt: z.iso.datetime(),
    key: z
      .string()
      .regex(/^(portfolio|decision|tca|economic|service|resource|contract):[a-f0-9-]{36}$/),
  }),
})
export const enterpriseReviewReportQuerySchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  projection: z.enum(['permitted', 'full', 'restricted']).default('permitted'),
  returnPath: z.string().max(300).optional(),
  returnFilter: z.string().max(4000).optional(),
  returnPeriod: z.string().max(1000).optional(),
})
export const enterpriseReviewReportKindSchema = z.enum(ENTERPRISE_REVIEW_REPORT_KINDS)

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const scope = z.strictObject({
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
})
export const enterpriseReviewFixedRefSchema = z
  .strictObject({
    kind: enterpriseReviewReportKindSchema,
    runId: enterpriseUuidSchema,
    revisionId: enterpriseUuidSchema,
    format: z.string().min(1),
    version: z.number().int().positive(),
    engineVersion: z.string().min(1),
    inputHash: hash,
    resultHash: hash,
    fingerprint: hash,
    fingerprintBasis: z.enum(['document_fingerprint', 'revision_payload_hash']),
  })
  .superRefine((v, c) => {
    const contract = {
      portfolio: ['ai-cost-dashboard/portfolio-evaluation', 1, 'document_fingerprint'],
      decision: ['ai-cost-dashboard/decision-evaluation', 1, 'document_fingerprint'],
      tca: ['ai-cost-dashboard/result', 3, 'document_fingerprint'],
      economic: ['ai-cost-dashboard/economic-evaluation', 1, 'revision_payload_hash'],
    } as const
    const [format, version, basis] = contract[v.kind]
    const workflow =
      v.kind === 'decision' && v.format === 'ai-cost-dashboard/decision-workflow-evaluation'
    const supplyChain =
      v.kind === 'decision' &&
      v.format === 'ai-cost-dashboard/token-supply-chain-evaluation' &&
      v.engineVersion === 'token-supply-chain/1'
    const currentPortfolio =
      v.kind === 'portfolio' &&
      v.format === format &&
      v.version === 2 &&
      v.engineVersion === 'enterprise-portfolio-2.0.0'
    if (
      (!workflow && !supplyChain && v.format !== format) ||
      (v.version !== version && !currentPortfolio) ||
      v.fingerprintBasis !== basis
    )
      c.addIssue({
        code: 'custom',
        message: '지원하는 고정 format/version/fingerprint 기준이 필요합니다.',
      })
  })
const fixedDocument = z.unknown().superRefine((raw, c) => {
  try {
    const format = (raw as { format?: unknown })?.format
    if (format === 'ai-cost-dashboard/portfolio-evaluation') parsePortfolioEvaluationDocument(raw)
    else if (format === 'ai-cost-dashboard/decision-evaluation')
      parseEnterpriseDecisionEvaluationDocument(raw)
    else if (format === 'ai-cost-dashboard/decision-workflow-evaluation')
      parseDecisionWorkflowEvaluation(raw)
    else if (format === 'ai-cost-dashboard/token-supply-chain-evaluation')
      parseSupplyChainEvaluation(raw)
    else if (format === 'ai-cost-dashboard/result') parseTcaResultDocument(raw)
    else if (format === 'ai-cost-dashboard/economic-evaluation')
      economicEvaluationResult1Schema.parse(raw)
    else throw new Error()
  } catch {
    c.addIssue({ code: 'custom', message: '검증된 고정 보고 문서가 필요합니다.' })
  }
})
export const enterpriseReviewReportSchema = z
  .strictObject({
    format: z.literal('ai-cost-dashboard/enterprise-review-report'),
    version: z.literal(1),
    scope,
    fixed: enterpriseReviewFixedRefSchema,
    engineRefs: z.array(enterpriseReviewFixedRefSchema),
    name: z.string().min(1),
    period: enterpriseReviewPeriodSchema,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable(),
    syntheticDependency: z.boolean(),
    outputPolicy: z.strictObject({
      version: z.literal('enterprise-review-output/1'),
      projection: z.enum(['full', 'restricted']),
      maskedFields: z.array(z.string()),
    }),
    projectionHash: hash,
    document: fixedDocument.nullable(),
    restrictions: z.array(z.string()),
    returnPosition: z.strictObject({
      scope,
      path: z.string(),
      filter: enterpriseReviewFilterSchema,
      period: enterpriseReviewPeriodSchema,
      selection: z.strictObject({
        kind: enterpriseReviewReportKindSchema,
        runId: enterpriseUuidSchema,
      }),
    }),
  })
  .superRefine((v, c) => {
    if (v.document !== null) {
      const doc = v.document as Record<string, unknown>
      if (
        doc.format !== v.fixed.format ||
        doc.version !== v.fixed.version ||
        doc.engineVersion !== v.fixed.engineVersion ||
        doc.resultHash !== v.fixed.resultHash ||
        (doc.inputHash ?? doc.inputManifestHash) !== v.fixed.inputHash ||
        (v.fixed.fingerprintBasis === 'document_fingerprint' &&
          doc.fingerprint !== v.fixed.fingerprint)
      )
        c.addIssue({ code: 'custom', message: '보고 metadata는 원 고정 문서와 일치해야 합니다.' })
    }
    if (
      (v.outputPolicy.projection === 'restricted') !== (v.document === null) ||
      v.returnPosition.scope.organizationId !== v.scope.organizationId ||
      v.returnPosition.scope.dataMode !== v.scope.dataMode ||
      v.returnPosition.selection.kind !== v.fixed.kind ||
      v.returnPosition.selection.runId !== v.fixed.runId ||
      canonicalJson(v.returnPosition.period) !== canonicalJson(v.period) ||
      !v.engineRefs.some((ref) => canonicalJson(ref) === canonicalJson(v.fixed)) ||
      new Set(v.engineRefs.map((ref) => `${ref.kind}:${ref.runId}`)).size !== v.engineRefs.length ||
      (v.document !== null &&
        (v.outputPolicy.maskedFields.length !== 0 || v.restrictions.length !== 0)) ||
      (v.document === null &&
        ![
          'document',
          'total',
          'difference',
          'rank',
          'ratio',
          'cost',
          'value',
          'constraints',
          'source_details',
        ].every((field) => v.outputPolicy.maskedFields.includes(field)))
    )
      c.addIssue({ code: 'custom', message: '고정 실행·출력 mask·복귀 범위가 일치해야 합니다.' })
  })
