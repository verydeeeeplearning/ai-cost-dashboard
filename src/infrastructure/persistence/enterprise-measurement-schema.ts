import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { assertWorkloadSupplyChainRequirement } from '@/domain/enterprise/workload-requirement'
import { workloadResultMetadataSchema } from './workload-result-binding-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ENTERPRISE_QUANTITY_UNITS, ENTERPRISE_SOURCE_KINDS } from '@/domain/enterprise/context'
import { assertOutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import { assertEnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import { assertEnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { MeasurementImport } from '@/domain/enterprise/measurement-dataset'
import {
  enterpriseDecimalSchema,
  enterprisePeriodSchema,
  enterpriseProvenanceSchema,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'

const checkDomain =
  <T>(check: (value: T) => void) =>
  (value: T, ctx: z.RefinementCtx) => {
    try {
      check(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 입력입니다.',
      })
    }
  }
const text = z.string().min(1).max(200)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const count = z.string().regex(/^[0-9]{1,200}$/)
const version = {
  ...enterpriseRevisionSchema.shape,
  ...enterpriseScopeSchema.shape,
  schemaVersion: z.literal(1),
}
export const outcomeDefinitionRevisionSchema = z
  .strictObject({
    ...version,
    serviceId: enterpriseUuidSchema,
    status: z.enum(['draft', 'complete']),
    outcomeKind: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
    outcomeUnit: text,
    unit: z.enum(['item', 'request']),
    period: enterprisePeriodSchema,
    populationId: text,
    deduplicationRule: z.literal('outcome_id'),
    completionRule: z.string().min(1).max(2000).nullable(),
    qualityRule: z.string().min(1).max(2000).nullable(),
    sloRule: z.string().min(1).max(2000).nullable(),
    maxAttempts: z.number().int().min(1).max(100),
    reworkDeadline: z.string(),
    humanReviewPolicy: z.string().min(1).max(2000).nullable(),
    failurePolicy: z.string().min(1).max(2000).nullable(),
  })
  .superRefine(checkDomain(assertOutcomeDefinitionRevision))
const supplyIdentifier = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)
export const workloadSupplyChainRequirementSchema = z
  .strictObject({
    format: z.literal('workload-supply-chain-requirement'),
    version: z.literal(1),
    languages: z.array(supplyIdentifier.max(40)).max(16),
    capabilities: z.array(supplyIdentifier).max(32),
    minimumContextTokens: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
    minimumQualityPassRate: enterpriseDecimalSchema.optional(),
    minimumSloPassRate: enterpriseDecimalSchema.optional(),
    policy: z.strictObject({
      processingRegions: z.array(supplyIdentifier).max(16),
      storageRegions: z.array(supplyIdentifier).max(16),
      maximumRetentionDays: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
      allowsTraining: z.boolean().nullable(),
      requiresTenantIsolation: z.boolean(),
      allowedLicenses: z.array(supplyIdentifier).max(16),
    }),
  })
  .superRefine(checkDomain(assertWorkloadSupplyChainRequirement))
export const workloadRequirementRevisionSchema = z.strictObject({
  ...version,
  serviceId: enterpriseUuidSchema,
  definitionRevisionId: enterpriseUuidSchema,
  status: z.enum(['draft', 'complete']),
  period: enterprisePeriodSchema,
  populationId: text,
  unit: z.enum(ENTERPRISE_QUANTITY_UNITS),
  minimumQualityScore: enterpriseDecimalSchema.nullable(),
  maximumE2eMs: enterpriseDecimalSchema.nullable(),
  maximumAttempts: z.number().int().min(1).max(100),
  supplyChain: workloadSupplyChainRequirementSchema.optional(),
})
const row = {
  sourceRecordKey: text,
  serviceId: enterpriseUuidSchema,
  definitionRevisionId: enterpriseUuidSchema,
  populationId: text,
  period: enterprisePeriodSchema,
  occurredAt: z.string(),
}
const jointBasis = z.enum(['direct_joint', 'marginal_only', 'assumed_joint'])
export const enterpriseMeasurementSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      ...row,
      kind: z.literal('outcome'),
      evaluationStage: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
      outcomeId: text,
      attemptNo: z.number().int().min(1).max(100),
      status: z.enum([
        'arrived',
        'processing',
        'accepted',
        'rejected',
        'abandoned',
        'cancelled',
        'pending_review',
      ]),
      qualityPassed: z.boolean().nullable(),
      sloPassed: z.boolean().nullable(),
      jointBasis,
      acceptedDraft: z.boolean().nullable(),
    }),
    z.strictObject({
      ...row,
      kind: z.literal('quality'),
      evaluationStage: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
      populationCount: count,
      eligibleCount: count,
      missingCount: count,
      qualityPassedCount: count.nullable(),
      sloPassedCount: count.nullable(),
      jointPassedCount: count.nullable(),
      jointBasis,
      sampleMethod: z.enum(['full_population', 'sampled', 'synthetic_sample']),
    }),
    z.strictObject({
      ...row,
      kind: z.literal('labor'),
      phase: z.enum(['baseline', 'alternative']),
      roleId: text,
      economicEventId: text,
      value: z.discriminatedUnion('status', [
        z.strictObject({
          status: z.literal('known'),
          quantity: enterpriseDecimalSchema,
          unit: z.enum(['person_minute', 'person_hour']),
        }),
        z.strictObject({
          status: z.literal('unknown'),
          reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/),
        }),
      ]),
    }),
  ])
  .superRefine(checkDomain(assertEnterpriseMeasurement))
const cohort = z.strictObject({
  cohortId: text,
  basis: z.enum(['cohort_complete', 'period_operational']),
  closed: z.boolean(),
  observedUntil: z.string(),
  expectedPopulationCount: count.nullable(),
})
const completeness = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('complete') }),
  z.strictObject({
    kind: z.literal('partial'),
    missingScope: z.string().min(1).max(2000),
    excludedRecordKeys: z.array(text).max(10000),
  }),
])
const observation = {
  serviceId: enterpriseUuidSchema,
  definitionRevisionId: enterpriseUuidSchema,
  measurementKind: z.enum(['outcome', 'quality', 'labor']),
  sourceHash: hash,
  mappingRevisionId: enterpriseUuidSchema,
  period: enterprisePeriodSchema,
  populationId: text,
  unit: z.enum(ENTERPRISE_QUANTITY_UNITS),
  cohort,
  datumBasis: z.enum(['assumed', 'observed']),
  provenance: enterpriseProvenanceSchema,
  completeness,
  records: z.array(enterpriseMeasurementSchema).max(10000),
  workloadResultMetadata: workloadResultMetadataSchema.optional(),
}
export const measurementDatasetRevisionSchema = z.strictObject({
  ...version,
  ...observation,
  sourceImportId: enterpriseUuidSchema,
  supersedesRevisionId: enterpriseUuidSchema.nullable(),
})
const permission = z.enum(['allowed', 'denied', 'unconfirmed'])
const rights = z
  .strictObject({
    ...enterpriseRevisionSchema.shape,
    sourceKind: z.enum(ENTERPRISE_SOURCE_KINDS),
    sourceRevisionId: text,
    checkedAt: z.string().nullable(),
    evidenceLocation: z.string().min(1).max(4000).nullable(),
    permissions: z.strictObject({
      read: permission,
      store: permission,
      process: permission,
      internal_report: permission,
      external_report: permission,
      redistribute: permission,
    }),
    validFrom: z.string().nullable(),
    validUntil: z.string().nullable(),
    attribution: z.string().min(1).max(4000).nullable(),
    restrictions: z.array(z.string().min(1).max(4000)).max(100),
  })
  .superRefine(checkDomain(assertEnterpriseSourceRightsRevision))
const capture = z.strictObject({
  mode: z.literal('stored'),
  sourceLocation: z.string().min(1).max(4000),
  storageLocation: z.string().min(1).max(4000),
  bodyStored: z.literal(true),
  rawBytesHash: hash,
  capturedAt: z.string(),
  mimeType: text,
  encoding: text.nullable(),
  byteLength: z
    .number()
    .int()
    .min(0)
    .max(5 * 1024 * 1024),
})
export const measurementImportSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  ...observation,
  id: enterpriseUuidSchema,
  sourceRevisionId: text,
  parserVersion: text,
  capture,
  rights,
  state: z.enum(['preview', 'validated', 'confirmed', 'rejected']),
  generation: z.number().int().nonnegative(),
  validationHash: hash.nullable(),
  createdAt: z.string(),
  createdBy: enterpriseUuidSchema,
  errors: z
    .array(
      z.strictObject({ sourceRecordKey: text, code: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/) }),
    )
    .max(10000),
})

/** 앱의 enterpriseRevisionHash와 동일한 전체 typed 개정 hash입니다. */
export function enterpriseMeasurementRevisionHash(value: EnterpriseRevision): string {
  return createHash('sha256')
    .update(
      canonicalJson(
        Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'payloadHash')),
      ),
    )
    .digest('hex')
}
/** 미리보기 검증은 원문·매핑·확정 범위·행·진단을 포함하며 상태 전이와 generation은 제외합니다. */
export function measurementValidationHash(value: MeasurementImport): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        sourceHash: value.sourceHash,
        mappingRevisionId: value.mappingRevisionId,
        definitionRevisionId: value.definitionRevisionId,
        measurementKind: value.measurementKind,
        period: value.period,
        populationId: value.populationId,
        unit: value.unit,
        cohort: value.cohort,
        datumBasis: value.datumBasis,
        provenance: value.provenance,
        completeness: value.completeness,
        records: value.records,
        errors: value.errors,
        ...(value.workloadResultMetadata !== undefined
          ? { workloadResultMetadata: value.workloadResultMetadata }
          : {}),
      }),
    )
    .digest('hex')
}
