import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { z } from 'zod'
import {
  assertWorkloadResultBinding,
  assertWorkloadResultMetadata,
  assertWorkloadResultTarget,
} from '@/domain/enterprise/workload-result-binding'
import {
  enterpriseDecimalSchema,
  enterprisePeriodSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'

const check =
  <T>(assert: (value: T) => void) =>
  (value: T, ctx: z.RefinementCtx) => {
    try {
      assert(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 결과 참조입니다.',
      })
    }
  }
const id = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const count = z
  .string()
  .regex(/^[0-9]{1,200}$/)
  .nullable()
const target = {
  configurationKey: id,
  configurationHash: hash,
  packRevisionId: id,
  packHash: hash,
  cohortId: z.string().min(1).max(200),
  split: id.nullable(),
  holdout: z.boolean().nullable(),
}
export const workloadResultTargetSchema = z
  .strictObject(target)
  .superRefine(check(assertWorkloadResultTarget))
export const workloadResultMetadataSchema = z
  .strictObject({
    ...target,
    format: z.literal('registered-workload-result-metadata'),
    version: z.literal(1),
    sourceHash: hash,
    sampleMethod: z.enum(['full_population', 'sampled', 'synthetic_sample', 'unknown']),
    sampleCount: count,
    missingCount: count,
    languages: z.array(id.max(40)).max(16),
    capabilities: z.array(id.max(80)).max(32),
    contextTokens: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
    maximumE2eMs: enterpriseDecimalSchema.nullable(),
    basis: z.enum(['documented', 'observed', 'synthetic']),
    qualityScoreThreshold: enterpriseDecimalSchema.nullable(),
  })
  .superRefine(check(assertWorkloadResultMetadata))
export const workloadResultBindingSchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    format: z.literal('workload-result-binding'),
    version: z.literal(1),
    definitionRevisionId: enterpriseUuidSchema,
    definitionHash: hash,
    requirementRevisionId: enterpriseUuidSchema,
    requirementHash: hash,
    serviceId: enterpriseUuidSchema,
    period: enterprisePeriodSchema,
    populationId: z.string().min(1).max(200),
    unit: z.enum(['item', 'request']),
    result: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.enum(['dataset', 'evidence']),
        revisionId: enterpriseUuidSchema,
        payloadHash: hash,
      }),
      z.strictObject({
        kind: z.literal('fact'),
        revisionId: enterpriseUuidSchema,
        payloadHash: hash,
        sourceId: z.string().min(1).max(200),
        sourceRecordKey: z.string().min(1).max(200),
        sourceRevision: z.string().min(1).max(200),
      }),
    ]),
    sourceHash: hash,
    sourceRevisionId: enterpriseUuidSchema,
    sourceContext: z.discriminatedUnion('scope', [
      z.strictObject({ scope: z.literal('public') }),
      z.strictObject({ scope: z.literal('organization'), ...enterpriseScopeSchema.shape }),
    ]),
    target: workloadResultTargetSchema,
    targetHash: hash,
    metadataHash: hash.nullable(),
    rightsRevisionId: enterpriseUuidSchema,
    rightsHash: hash,
    sourceStateRevisionId: enterpriseUuidSchema,
    checkedAt: z.string(),
    applicability: z.enum(['direct', 'related', 'incompatible', 'unknown']),
    reasonCodes: z.array(z.string().min(1).max(200)).max(100),
  })
  .superRefine(check(assertWorkloadResultBinding))
  .superRefine((value, ctx) => {
    if (createHash('sha256').update(canonicalJson(value.target)).digest('hex') !== value.targetHash)
      ctx.addIssue({
        code: 'custom',
        path: ['targetHash'],
        message: '고정 대상 hash가 등록 조건과 다릅니다.',
      })
  })
