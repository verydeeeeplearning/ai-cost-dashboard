import 'server-only'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import { enterpriseCostFromDto } from '@/application/enterprise/mappers/alternative'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  SupportChargeCalculation,
  SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'
import { assertSupportChargePolicyRevision } from '@/domain/tca/support-charge-revision'
import { parseSupportChargePolicy } from './support-charge-policy-schema'
const supportChargePolicySchema = z.unknown().transform((raw, context) => {
  try {
    return parseSupportChargePolicy(raw)
  } catch {
    context.addIssue({ code: 'custom', message: '지원료 정책의 엄격한 형식이 필요하다.' })
    return z.NEVER
  }
})
import {
  enterpriseScopeSchema,
  enterpriseRevisionSchema,
  enterpriseUuidSchema,
  enterpriseEvidenceRefSchema,
  enterpriseCostValueSchema,
  enterpriseDecimalSchema,
} from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const ref = z.strictObject({ id: enterpriseUuidSchema, hash })
export const supportChargePolicyRevisionSchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    ...enterpriseRevisionSchema.shape,
    schemaVersion: z.literal(1),
    boundaryRevisionId: enterpriseUuidSchema,
    name: z.string().min(1).max(200),
    policy: supportChargePolicySchema,
    evidence: z.array(enterpriseEvidenceRefSchema).max(1000),
    assumptions: z.array(z.string().min(1).max(2000)).max(1000),
  })
  .superRefine((value, context) => {
    try {
      assertSupportChargePolicyRevision(value)
    } catch {
      context.addIssue({ code: 'custom', message: '지원료 정책 개정의 범위·근거가 유효해야 한다.' })
    }
  })
const resultSchema = z.strictObject({
  formulaVersion: z.literal('support-charge/1'),
  policy: supportChargePolicySchema,
  base: enterpriseCostValueSchema.transform(enterpriseCostFromDto),
  cost: enterpriseCostValueSchema.transform(enterpriseCostFromDto),
  includedBaseLineIds: z.array(enterpriseUuidSchema).max(10000),
  excludedBaseLineIds: z.array(enterpriseUuidSchema).max(10000),
  segments: z
    .array(
      z.strictObject({
        quantity: enterpriseDecimalSchema,
        rate: enterpriseDecimalSchema,
        exactAmount: z.strictObject({
          numerator: z.string().regex(/^\d+$/).max(200),
          denominator: z
            .string()
            .regex(/^[1-9]\d*$/)
            .max(200),
        }),
      }),
    )
    .max(1000),
  appliedMinimum: z.boolean(),
  appliedMaximum: z.boolean(),
})
export const supportChargeCalculationSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  ...enterpriseRevisionSchema.shape,
  schemaVersion: z.literal(1),
  revisionNo: z.literal(1),
  parentRevisionId: z.null(),
  formulaVersion: z.literal('support-charge/1'),
  boundary: ref,
  sourceLedger: ref,
  policy: ref,
  outputLine: ref,
  baseLines: z.array(ref).max(10000),
  dependencyCalculations: z.array(ref).max(10000),
  result: resultSchema,
})
export function serializeSupportChargeCalculation(value: SupportChargeCalculation) {
  return {
    ...value,
    result: {
      ...value.result,
      base: tcaCostDto(value.result.base),
      cost: tcaCostDto(value.result.cost),
    },
  }
}
export function supportChargeRevisionHash(
  value: SupportChargePolicyRevision | SupportChargeCalculation,
): string {
  const payload = 'result' in value ? serializeSupportChargeCalculation(value) : value
  const { payloadHash: _hash, ...document } = payload
  void _hash
  return createHash('sha256').update(canonicalJson(document)).digest('hex')
}
export function parseSupportChargePolicyRevision(raw: unknown): SupportChargePolicyRevision {
  const result = supportChargePolicyRevisionSchema.safeParse(raw)
  if (!result.success || supportChargeRevisionHash(result.data) !== result.data.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return result.data
}
export function parseSupportChargeCalculation(raw: unknown): SupportChargeCalculation {
  const result = supportChargeCalculationSchema.safeParse(raw)
  if (!result.success || supportChargeRevisionHash(result.data) !== result.data.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const value = result.data
  if (
    new Set(value.baseLines.map((ref) => ref.id.toLowerCase())).size !== value.baseLines.length ||
    new Set(value.dependencyCalculations.map((ref) => ref.id.toLowerCase())).size !==
      value.dependencyCalculations.length ||
    canonicalJson(value.baseLines.map((ref) => ref.id.toLowerCase()).toSorted()) !==
      canonicalJson(value.result.includedBaseLineIds.map((id) => id.toLowerCase()).toSorted())
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
