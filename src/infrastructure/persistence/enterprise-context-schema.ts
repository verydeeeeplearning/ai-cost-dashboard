import { z } from 'zod'
import {
  ENTERPRISE_QUANTITY_UNITS,
  ENTERPRISE_RECOGNITION_BASES,
  ENTERPRISE_SOURCE_KINDS,
  assertEnterpriseEvidenceRef,
  assertEnterpriseMoney,
  assertEnterprisePeriod,
  assertEnterpriseQuantity,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import {
  assertEnterpriseProvenance,
  assertEnterpriseRevision,
  assertEnterpriseRevisionRef,
} from '@/domain/enterprise/revision'
import { isCurrencyCode } from '@/domain/value-objects/money'

function checkDomain<T>(assertion: (value: T) => unknown) {
  return (value: T, context: z.RefinementCtx): void => {
    try {
      assertion(value)
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 입력입니다.',
      })
    }
  }
}

export const enterpriseUuidSchema = z.string().superRefine(checkDomain(assertEnterpriseUuid))
export const enterpriseDecimalSchema = z.string().superRefine(checkDomain(parseEnterpriseDecimal))
export const enterpriseDataModeSchema = z.enum(['demo', 'customer'])
export const enterpriseScopeSchema = z
  .strictObject({
    organizationId: enterpriseUuidSchema,
    dataMode: enterpriseDataModeSchema,
  })
  .superRefine(checkDomain(assertEnterpriseScope))

export const enterprisePeriodSchema = z
  .strictObject({
    start: z.string(),
    end: z.string(),
    timeZone: z.string(),
  })
  .superRefine(checkDomain(assertEnterprisePeriod))

export const enterpriseQuantitySchema = z
  .strictObject({
    value: enterpriseDecimalSchema,
    unit: z.enum(ENTERPRISE_QUANTITY_UNITS),
    period: enterprisePeriodSchema,
    populationId: z.string().min(1).max(200),
  })
  .superRefine(checkDomain(assertEnterpriseQuantity))

export const enterpriseMoneySchema = z
  .strictObject({
    amount: enterpriseDecimalSchema,
    currency: z.string(),
    recognitionBasis: z.enum(ENTERPRISE_RECOGNITION_BASES),
  })
  .superRefine(checkDomain(assertEnterpriseMoney))

const fixedPublicIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/)
  .refine((value) => !/^(latest|current|head)$/i.test(value), '고정된 공개 개정 ID가 필요합니다.')

export const enterpriseEvidenceRefSchema = z.discriminatedUnion('scope', [
  z.strictObject({
    scope: z.literal('public'),
    dataType: z.enum(ENTERPRISE_SOURCE_KINDS),
    revisionId: fixedPublicIdSchema,
    applicabilityRevisionId: fixedPublicIdSchema,
  }),
  z.strictObject({
    scope: z.literal('organization'),
    organizationId: enterpriseUuidSchema,
    dataMode: enterpriseDataModeSchema,
    dataType: z.enum(ENTERPRISE_SOURCE_KINDS),
    revisionId: enterpriseUuidSchema,
    applicabilityRevisionId: enterpriseUuidSchema,
  }),
])

/** 구조 검증만으로 소유권을 인정하지 않는다. 현재 권한은 저장·조회 유스케이스에서 검사한다. */
export const enterpriseContextSchema = z
  .strictObject({
    scope: enterpriseScopeSchema,
    period: enterprisePeriodSchema,
    references: z.array(enterpriseEvidenceRefSchema).max(1000),
  })
  .superRefine(
    checkDomain((value) => {
      for (const reference of value.references) assertEnterpriseEvidenceRef(reference, value.scope)
    }),
  )

export const enterpriseProvenanceSchema = z
  .strictObject({
    sourceKind: z.enum(ENTERPRISE_SOURCE_KINDS),
    syntheticDependency: z.boolean(),
  })
  .superRefine(checkDomain(assertEnterpriseProvenance))

export const enterpriseRevisionRefSchema = z
  .strictObject({
    entityId: enterpriseUuidSchema,
    revisionId: enterpriseUuidSchema,
  })
  .superRefine(checkDomain(assertEnterpriseRevisionRef))

export const enterpriseRevisionSchema = z
  .strictObject({
    id: enterpriseUuidSchema,
    entityId: enterpriseUuidSchema,
    revisionNo: z.number().int().positive(),
    parentRevisionId: enterpriseUuidSchema.nullable(),
    schemaVersion: z.number().int().positive(),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: z.string(),
    createdBy: enterpriseUuidSchema,
  })
  .superRefine(checkDomain(assertEnterpriseRevision))

const costAmountSchema = z.strictObject({
  amount: enterpriseDecimalSchema,
  currency: z.string().refine(isCurrencyCode, '대문자 3자리 통화 코드가 필요합니다.'),
})
const reasonCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/)

export const enterpriseCostValueSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('calculated'), value: costAmountSchema }),
  z.strictObject({
    status: z.literal('unknown'),
    reasonCode: reasonCodeSchema,
    missingFields: z.array(z.string().min(1).max(200)).max(1000),
    knownPartial: costAmountSchema.optional(),
  }),
  z.strictObject({ status: z.literal('not_applicable'), reasonCode: reasonCodeSchema }),
])
