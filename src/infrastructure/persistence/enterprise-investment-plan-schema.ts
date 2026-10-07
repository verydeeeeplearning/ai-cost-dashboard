import 'server-only'
import { z } from 'zod'
import {
  assertCapitalPlanRevision,
  assertContractConsumptionRevision,
} from '@/domain/enterprise/investment-plan-revisions'
import {
  enterpriseScopeSchema,
  enterpriseRevisionSchema,
  enterpriseUuidSchema,
  enterprisePeriodSchema,
  enterpriseEvidenceRefSchema,
  enterpriseDecimalSchema,
} from './enterprise-context-schema'
import { investmentMoneySchema, investmentCashEventSchema } from './enterprise-investment-schema'
const ref = z.strictObject({ entityId: enterpriseUuidSchema, revisionId: enterpriseUuidSchema })
const scope = enterpriseScopeSchema.shape
const metadata = { ...scope, ...enterpriseRevisionSchema.shape, schemaVersion: z.literal(1) }
const consumptionEvent = z.strictObject({
  ...scope,
  id: z.string().min(1).max(200),
  contractRevision: ref,
  at: z.string(),
  kind: z.enum(['addition', 'consumption', 'expiration']),
  value: enterpriseDecimalSchema,
  unit: z.string().min(1).max(100),
  sku: z.string().min(1).max(200),
  region: z.string().min(1).max(200),
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
})
export const consumptionInputSchema = z.strictObject({
  ...scope,
  contractRevision: ref,
  period: enterprisePeriodSchema,
  unit: z.string().min(1).max(100),
  sku: z.string().min(1).max(200),
  region: z.string().min(1).max(200),
  opening: enterpriseDecimalSchema,
  closing: enterpriseDecimalSchema,
  expiresAt: z.string().nullable(),
  events: z.array(consumptionEvent).max(10000),
})
const planBase = {
  ...scope,
  revision: ref,
  startsAt: z.string(),
  confidence: z.enum(['hypothesis', 'confirmed']),
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
  monthlyOperatingCost: investmentMoneySchema,
}
export const capitalPlanSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...planBase,
    kind: z.literal('purchase'),
    purchasePrice: investmentMoneySchema,
    lifeMonths: z.number().int().min(1).max(1200),
    residualValue: investmentMoneySchema.nullable(),
  }),
  z.strictObject({ ...planBase, kind: z.literal('lease'), monthlyRent: investmentMoneySchema }),
])
const check =
  <T>(assertion: (value: T) => void) =>
  (value: T, ctx: z.RefinementCtx) => {
    try {
      assertion(value)
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: '저장 개정의 기간·참조·원량 보존을 확인해야 합니다.',
      })
    }
  }
export const contractConsumptionRevisionSchema = z
  .strictObject({
    ...metadata,
    consumption: consumptionInputSchema,
    replacesRevisionId: enterpriseUuidSchema.nullable(),
  })
  .superRefine(check(assertContractConsumptionRevision))
export const capitalPlanRevisionSchema = z
  .strictObject({
    ...metadata,
    name: z.string().min(1).max(200),
    plan: capitalPlanSchema,
    period: enterprisePeriodSchema,
    recognitionMonths: z.number().int().min(0).max(1200),
    managementPolicy: z.literal('straight_line_management'),
    payments: z.array(investmentCashEventSchema).max(10000),
    quotedSale: z
      .strictObject({
        event: investmentCashEventSchema,
        quotationEvidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
      })
      .nullable(),
  })
  .superRefine(check(assertCapitalPlanRevision))
