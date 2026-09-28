import { z } from 'zod'
import { DomainError } from '@/domain/errors/domain-error'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { PRICE_DIMENSIONS } from '@/domain/platform/catalog/price-revision'
import { priceSelectionOf } from '@/domain/platform/catalog/resolve-price'
import { Decimal } from '@/domain/value-objects/decimal'
import { calendarDate, decimalString, text } from './value-schema'

const boundedText = text
  .max(200)
  .refine((value) => !/[\u0000-\u001f]/.test(value), '제어 문자를 포함할 수 없다.')
const currency = z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 통화 코드여야 한다')
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('public') }),
  z.strictObject({ kind: z.literal('organization'), organizationId: boundedText }),
])
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const billingPeriod = z.enum(['hour', 'month', 'year', 'one_time'])

const conditions = z.strictObject({
  commitmentMonths: integer.min(1).optional(),
  upfrontAmount: decimalString.optional(),
  billingPeriod: billingPeriod.optional(),
  contextTokens: z.strictObject({ from: integer, until: integer.nullable() }).optional(),
  utcWindows: z
    .array(
      z.strictObject({
        weekdays: z.array(integer.max(6)).min(1),
        startMinute: integer.max(1439),
        endMinute: integer.max(1440),
        priority: integer,
      }),
    )
    .min(1)
    .optional(),
  batch: z.boolean().optional(),
  cacheTtlSeconds: integer.min(1).optional(),
  minimumSeats: integer.min(1).optional(),
  gpusPerUnit: integer.min(1).optional(),
  combinableDiscounts: z.array(z.enum(['batch', 'cache', 'commitment'])).optional(),
})

export const priceRevisionSchema = z.strictObject({
  id: boundedText,
  scope,
  logicalKey: boundedText,
  modelId: boundedText.nullable(),
  optionId: boundedText,
  provider: boundedText,
  channel: boundedText,
  region: boundedText.nullable(),
  dimension: z.enum(PRICE_DIMENSIONS),
  unitQuantity: decimalString,
  rate: decimalString,
  currency,
  conditions,
  effectiveFrom: calendarDate.nullable(),
  effectiveUntil: calendarDate.nullable(),
  effectiveDateStatus: z.enum(['confirmed', 'unknown']),
  evidenceIds: z.array(boundedText).min(1),
  conversionFxRevisionId: boundedText.nullable(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
})

/** JSON의 원문 숫자를 먼저 검사하고, 도메인의 기간·조건·선납·불변성 검증을 재사용한다. */
export const priceSelectionSchema = z
  .strictObject({
    query: z.strictObject({
      scope,
      modelId: boundedText.nullable(),
      optionId: boundedText,
      provider: boundedText,
      channel: boundedText,
      region: boundedText.nullable(),
      valuationDate: calendarDate,
      contractPolicy: z.enum(['contract_required', 'contract_then_public']).optional(),
      commitmentMonths: integer.min(1).optional(),
      gpusPerUnit: integer.min(1).optional(),
      billingPeriod: billingPeriod.optional(),
      conversionRates: z
        .array(
          z.strictObject({
            revisionId: boundedText,
            currency,
            perUsd: decimalString,
          }),
        )
        .optional(),
    }),
    revisions: z.array(priceRevisionSchema),
  })
  .transform((value, context) => {
    try {
      const { conversionRates, ...query } = value.query
      return priceSelectionOf({
        ...value,
        query: {
          ...query,
          ...(conversionRates === undefined
            ? {}
            : {
                conversionRates: conversionRates.map((rate) => ({
                  ...rate,
                  perUsd: Decimal.parse(rate.perUsd),
                })),
              }),
        },
      })
    } catch (error) {
      if (!(error instanceof DomainError) && !(error instanceof PlatformDomainError)) throw error
      context.issues.push({ code: 'custom', input: value, message: error.message })
      return z.NEVER
    }
  })
