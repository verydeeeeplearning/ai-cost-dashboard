import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ENTERPRISE_SOURCE_KINDS, assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import {
  assertEvidenceContext,
  assertEvidenceLocation,
  assertEnterpriseApplicabilityRevision,
  assertEnterpriseEvidenceRevision,
  assertEnterpriseEvidenceSourceRevision,
  type EnterpriseSourceIdentity,
} from '@/domain/enterprise/evidence-source'
import {
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterpriseProvenanceSchema,
} from './enterprise-context-schema'
import { measurementImportSchema } from './enterprise-measurement-schema'
import { assertEnterpriseRevision, type EnterpriseRevision } from '@/domain/enterprise/revision'

const refine =
  <T>(assertion: (value: T) => void) =>
  (value: T, ctx: z.RefinementCtx) => {
    try {
      assertion(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 근거입니다.',
      })
    }
  }
export const enterpriseEvidenceContextSchema = z
  .discriminatedUnion('scope', [
    z.strictObject({ scope: z.literal('public') }),
    z.strictObject({ scope: z.literal('organization'), ...enterpriseScopeSchema.shape }),
  ])
  .superRefine(refine(assertEvidenceContext))
const meta = {
  ...enterpriseRevisionSchema.shape,
  schemaVersion: z.literal(1),
  context: enterpriseEvidenceContextSchema,
}
export const enterpriseEvidenceSourceIdentitySchema = z
  .strictObject({
    context: enterpriseEvidenceContextSchema,
    id: enterpriseUuidSchema,
    currentRevisionId: enterpriseUuidSchema.nullable(),
    generation: z.number().int().nonnegative(),
    createdAt: z.string(),
    updatedAt: z.string(),
    createdBy: enterpriseUuidSchema,
  })
  .superRefine(
    refine((value: EnterpriseSourceIdentity) => {
      assertEnterpriseTimestamp(value.createdAt, 'createdAt')
      assertEnterpriseTimestamp(value.updatedAt, 'updatedAt')
      if (
        (value.currentRevisionId === null) !== (value.generation === 0) ||
        Date.parse(value.createdAt) > Date.parse(value.updatedAt)
      )
        throw new Error('원천 head와 생성·갱신 시각이 일치해야 합니다.')
    }),
  )
export const enterpriseEvidenceSourceSchema = z
  .strictObject({
    ...meta,
    sourceKind: z.enum(ENTERPRISE_SOURCE_KINDS),
    publisher: z.string().min(1).max(4000),
    sourceLocation: z.string(),
    accessMethod: z.enum(['link', 'upload', 'existing_catalog', 'documented_api']),
    sourceUnit: z.string().min(1).max(4000).nullable(),
    sourceSchemaVersion: z.string().min(1).max(200),
    catalogSourceId: enterpriseUuidSchema.nullable(),
  })
  .superRefine(refine(assertEnterpriseEvidenceSourceRevision))

/** 측정 수입이 보존하던 권리 형식을 그대로 재사용하며 정확 source UUID를 추가 검증합니다. */
export const enterpriseEvidenceRightsSchema = measurementImportSchema.shape.rights
  .safeExtend({ sourceRevisionId: enterpriseUuidSchema, schemaVersion: z.literal(1) })
  .superRefine(
    refine((value) => {
      if (value.evidenceLocation !== null) assertEvidenceLocation(value.evidenceLocation)
    }),
  )
export const enterpriseEvidenceCaptureSchema = z
  .discriminatedUnion('mode', [
    z.strictObject({
      mode: z.literal('link_only'),
      sourceLocation: z.string(),
      bodyStored: z.literal(false),
      rawBytesHash: z.null(),
      capturedAt: z.string().nullable(),
    }),
    measurementImportSchema.shape.capture,
  ])
  .superRefine(
    refine((value) => {
      assertEvidenceLocation(value.sourceLocation)
      if (value.capturedAt !== null) assertEnterpriseTimestamp(value.capturedAt, 'capturedAt')
    }),
  )
export const enterpriseEvidenceCaptureRevisionSchema = z
  .strictObject({
    ...meta,
    sourceRevisionId: enterpriseUuidSchema,
    rightsRevisionId: enterpriseUuidSchema,
    capture: enterpriseEvidenceCaptureSchema,
    storage: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('native') }),
      z.strictObject({ kind: z.literal('catalog'), evidenceId: enterpriseUuidSchema }),
      z.strictObject({ kind: z.literal('none') }),
    ]),
  })
  .superRefine(refine(assertEnterpriseRevision))
  .superRefine(
    refine((value) => {
      if ((value.capture.mode === 'link_only') !== (value.storage.kind === 'none'))
        throw new Error('본문이 없는 링크와 실제 저장 원문은 구분해야 합니다.')
      if (value.storage.kind === 'catalog' && value.context.scope !== 'public')
        throw new Error('기존 조직 원문의 mode를 자동 추정할 수 없습니다.')
    }),
  )
export const enterpriseEvidenceRevisionSchema = z
  .strictObject({
    ...meta,
    sourceRevisionId: enterpriseUuidSchema,
    captureRevisionId: enterpriseUuidSchema,
    rightsRevisionId: enterpriseUuidSchema,
    provenance: enterpriseProvenanceSchema,
    obtainedBy: z.enum(['measured', 'sampled', 'reported', 'estimated', 'unknown']),
    method: z.string().min(1).max(4000).nullable(),
    population: z.string().min(1).max(4000).nullable(),
    measurementBoundary: z.string().min(1).max(4000).nullable(),
    originalUnit: z.string().min(1).max(4000).nullable(),
    completeness: z.enum(['complete', 'partial', 'unknown']),
    missingScope: z.string().min(1).max(4000).nullable(),
    referenceRevisionId: enterpriseUuidSchema.nullable(),
  })
  .superRefine(refine(assertEnterpriseEvidenceRevision))
export const enterpriseApplicabilityRevisionSchema = z
  .strictObject({
    ...meta,
    evidenceContext: enterpriseEvidenceContextSchema,
    evidenceRevisionId: enterpriseUuidSchema,
    target: z.discriminatedUnion('type', [
      z.strictObject({
        type: z.literal('provider_offering'),
        entityId: enterpriseUuidSchema,
        revisionId: enterpriseUuidSchema,
      }),
      z.strictObject({
        type: z.literal('business_service'),
        entityId: enterpriseUuidSchema,
        revisionId: enterpriseUuidSchema,
      }),
      z.strictObject({
        type: z.literal('commercial_contract'),
        entityId: enterpriseUuidSchema,
        revisionId: enterpriseUuidSchema,
      }),
      z.strictObject({
        type: z.literal('resource_pool'),
        entityId: enterpriseUuidSchema,
        revisionId: enterpriseUuidSchema,
      }),
      z.strictObject({ type: z.literal('catalog_reference'), revisionId: enterpriseUuidSchema }),
    ]),
    status: z.enum(['exact', 'compatible', 'approximate', 'unknown', 'not_applicable']),
    reviewedAs: z.enum([
      'general_reference',
      'executed_customer_contract',
      'observed_resource_usage',
    ]),
    differences: z.array(z.string().min(1).max(4000)).max(100),
    reason: z.string().min(1).max(4000),
    reviewerId: enterpriseUuidSchema,
    reviewedAt: z.string(),
  })
  .superRefine(refine(assertEnterpriseApplicabilityRevision))
export const enterpriseSourceStateSchema = z
  .strictObject({
    ...meta,
    sourceRevisionId: enterpriseUuidSchema,
    state: z.enum(['unconfirmed', 'available', 'withdrawn', 'access_restricted', 'superseded']),
    replacementRevisionId: enterpriseUuidSchema.nullable(),
    reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
  })
  .superRefine(refine(assertEnterpriseRevision))
  .superRefine(
    refine((value) => {
      if (
        (value.state === 'superseded') !== (value.replacementRevisionId !== null) ||
        value.replacementRevisionId === value.sourceRevisionId
      )
        throw new Error('정정에는 같은 원천의 별도 후속 개정이 필요합니다.')
    }),
  )
export function enterpriseEvidenceRevisionHash(value: EnterpriseRevision): string {
  const document = Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== 'payloadHash'),
  )
  return createHash('sha256').update(canonicalJson(document)).digest('hex')
}
