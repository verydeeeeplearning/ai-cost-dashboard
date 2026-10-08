import 'server-only'
import { z } from 'zod'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import {
  enterpriseDecimalSchema as decimal,
  enterpriseUuidSchema as uuid,
  enterpriseEvidenceRefSchema as evidence,
} from './enterprise-context-schema'

export const chargeUnitSchema = z.strictObject({
  id: z.string().min(1).max(200),
  dimension: z.string().min(1).max(200),
})
const integer = z
  .string()
  .regex(/^[0-9]+$/)
  .max(40)
const factor = z.strictObject({ numerator: integer, denominator: integer })
const pin = z.strictObject({
  revisionId: uuid,
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  adopted: z.boolean(),
})
export const chargeMoneySchema = z
  .strictObject({ amount: decimal, currency: z.string().refine(isCurrencyCode) })
  .transform((v) => Money.of(Decimal.parse(v.amount), v.currency))
const unitConversion = z.strictObject({
  fromUnit: chargeUnitSchema,
  toUnit: chargeUnitSchema,
  factor,
  evidence: pin,
})
const fxConversion = z.strictObject({
  fromCurrency: z.string().refine(isCurrencyCode),
  toCurrency: z.string().refine(isCurrencyCode),
  factor,
  evidence: pin,
})
export const chargeAmountInputSchema = z.strictObject({
  quantity: z.strictObject({ value: decimal, unit: chargeUnitSchema.nullable() }).nullable(),
  rate: z
    .strictObject({
      price: chargeMoneySchema.nullable(),
      per: z.strictObject({ quantity: decimal, unit: chargeUnitSchema.nullable() }).nullable(),
    })
    .nullable(),
  currency: z.string().refine(isCurrencyCode).nullable(),
  unitConversion: unitConversion.nullable(),
  fxConversion: fxConversion.nullable(),
})
const cost = z.discriminatedUnion('status', [
  z
    .strictObject({ status: z.literal('calculated'), value: chargeMoneySchema })
    .transform((v) => calculatedCost(v.value)),
  z
    .strictObject({
      status: z.literal('unknown'),
      reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
      missingFields: z.array(z.string()).max(100),
    })
    .transform((v) => unknownCost(v.reasonCode, v.missingFields)),
])
export const chargeConversionDocumentSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    format: z.literal('ai-cost-dashboard/charge-conversion'),
    version: z.literal(1),
    kind: z.literal('unit'),
    fromUnit: chargeUnitSchema,
    toUnit: chargeUnitSchema,
    factor,
  }),
  z.strictObject({
    format: z.literal('ai-cost-dashboard/charge-conversion'),
    version: z.literal(1),
    kind: z.literal('fx'),
    fromCurrency: z.string().refine(isCurrencyCode),
    toCurrency: z.string().refine(isCurrencyCode),
    factor,
  }),
])
export const unitChargeLineSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/unit-charge'),
  version: z.literal(1),
  input: chargeAmountInputSchema,
  calculation: z.strictObject({
    cost,
    exactAmount: z
      .strictObject({
        numerator: z
          .string()
          .regex(/^-?[0-9]+$/)
          .max(300),
        denominator: z
          .string()
          .regex(/^[1-9][0-9]*$/)
          .max(300),
      })
      .nullable(),
    rounding: z.strictObject({ scale: z.literal(12), mode: z.literal('half_even') }),
    appliedConversionPins: z.array(pin).max(2),
  }),
  conversionFacts: z
    .array(
      z.strictObject({
        evidence,
        captureRevisionId: uuid,
        rawBytesHash: z.string().regex(/^[a-f0-9]{64}$/),
        document: chargeConversionDocumentSchema,
      }),
    )
    .max(2),
})
