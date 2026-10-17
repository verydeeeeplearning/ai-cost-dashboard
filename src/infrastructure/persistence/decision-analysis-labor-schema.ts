import { DECISION_LABOR_PHASES } from '@/domain/enterprise/decision-labor-phase'
import { z } from 'zod'
import type {
  DecisionAnalysisLaborBasis,
  DecisionAnalysisLaborSelection,
} from '@/domain/enterprise/decision-analysis-labor'
import {
  enterprisePeriodSchema as period,
  enterpriseUuidSchema as uuid,
  enterpriseDecimalSchema as decimal,
} from './enterprise-context-schema'
const text = z.string().min(1).max(2000)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const population = z.strictObject({
  occupation: text,
  industry: text,
  companySize: text,
  region: text,
})
export const decisionAnalysisLaborSelectionSchema = z.strictObject({
  alternativeRevisionId: uuid,
  reference: z.strictObject({ revisionId: text, itemId: text, normalizedHash: hash }),
  roleId: z.string().min(1).max(200),
  population,
  timeBasis: z.literal('worked'),
  reason: z.string().min(1).max(1000),
  phases: z.array(z.enum(DECISION_LABOR_PHASES)).min(1).max(4).optional(),
}) satisfies z.ZodType<DecisionAnalysisLaborSelection>
export const decisionAnalysisLaborBasisSchema = z.strictObject({
  selection: decisionAnalysisLaborSelectionSchema,
  reference: z.strictObject({
    id: text,
    contentHash: hash,
    sourceRef: text,
    sourcePeriod: period,
    currency: z.literal('KRW'),
    population,
    unit: z.literal('month'),
    timeBasis: z.literal('worked'),
    payComponents: z.array(text).min(1).max(20),
    employerBurden: z.literal('excluded'),
    syntheticDependency: z.literal(false),
    values: z.strictObject({ low: z.null(), base: decimal, high: z.null() }),
    rangeBasis: z.null(),
    monthlyHours: z.strictObject({
      value: decimal,
      timeBasis: z.literal('worked'),
      sourcePeriod: period,
      sourceRef: text,
    }),
  }),
  sourceRevisionId: uuid,
  source: z.strictObject({
    revisionId: text,
    itemId: text,
    normalizedHash: hash,
    sourceRevisionId: uuid,
    publisher: text,
    sourceLocation: text,
    evidenceDocumentId: text,
    documentLocation: text,
    rawBytesHash: hash,
    attribution: text,
    licenseEvidenceLocation: text,
    licenseEvidenceCapturedAt: text,
    licenseEvidenceRawBytesHash: hash,
    licenseLocation: text,
    licenseName: text,
    restrictions: z.array(text).max(64),
    publishedAt: text,
    retrievedAt: text,
    observedAt: z.null(),
    sourcePeriod: period,
    effectivePeriod: z.null(),
    workerPopulation: text,
    hoursDefinition: text,
    wagePage: z.number().int().positive(),
    hoursPage: z.number().int().positive(),
    definitionPages: z.array(z.number().int().positive()).max(32),
    limitations: z.array(text).max(64),
  }),
  pinHash: hash,
}) satisfies z.ZodType<DecisionAnalysisLaborBasis>
