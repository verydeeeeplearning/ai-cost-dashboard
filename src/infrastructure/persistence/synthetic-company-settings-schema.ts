import { z } from 'zod'
import { enterpriseUuidSchema, enterprisePeriodSchema } from './enterprise-context-schema'
import { decisionMonitorSchema } from './decision-monitor-schema'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SyntheticCompanySettingsCodec } from '@/application/enterprise/ports/synthetic-company-profiles'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const key = z.string().regex(/^[a-z0-9][a-z0-9._/-]{0,127}$/)
const unit = z.enum(['conversation', 'action', 'credit', 'effective_completion'])
const label = z.string().trim().min(1).max(200)
export const syntheticCompanySelectionSchema = z.strictObject({
  organizationId: enterpriseUuidSchema,
  dataMode: z.literal('demo'),
  caseId: enterpriseUuidSchema,
  decisionRecordId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  evaluationFingerprint: hash,
  alternativeRevisionId: enterpriseUuidSchema,
  profileKey: key,
})
export const syntheticCompanyProfileSchema = z.strictObject({
  key,
  version: key,
  serviceId: enterpriseUuidSchema,
  measurementBinding: z
    .strictObject({
      generatorVersion: z.literal('commerce-decision-facts/3'),
      definitionKey: z.literal('customer-support-company-cohort/v3'),
      populationId: z.literal('customer-support-company-1000/v3'),
      expectedPopulationCount: z.literal('1000'),
      plannedJointPassedCount: z.literal('950'),
      plannedLaborMinutes: z.literal('12000'),
      laborScope: z.literal('review_only'),
      roleBindings: z
        .array(z.strictObject({ sourceRoleKey: z.literal('support-reviewer'), roleId: label }))
        .max(1),
      operatingPins: z
        .array(z.strictObject({ id: enterpriseUuidSchema, payloadHash: hash }))
        .max(1),
    })
    .optional(),
  usagePlan: z
    .strictObject({
      policyVersion: z.literal('synthetic-company-usage-plan/1'),
      declaredAt: z.iso.datetime(),
      currency: z.enum(['USD', 'KRW']),
      monthlyAmount: z.string().regex(/^[1-9][0-9]*(?:\.[0-9]+)?$/),
      partialScope: z.literal('model_api_usage_only'),
    })
    .optional(),
  feedBinding: z
    .strictObject({
      sourceId: label,
      serviceKey: z.enum(['customer-support', 'support']),
      mappingRevisionId: enterpriseUuidSchema,
      mappingHash: hash,
      serviceRevisionId: enterpriseUuidSchema,
      decisionExternalKey: z.literal('synthetic-cs-configuration-review'),
      executionKey: z.literal('synthetic-cs-rollout'),
      configurationKey: z.literal('synthetic-api-small'),
    })
    .optional(),
  monitors: z.array(decisionMonitorSchema).max(99),
  coverage: z.strictObject({
    populationId: label,
    cohortId: label,
    definitionRevisionIds: z.array(enterpriseUuidSchema).min(1).max(99),
    targetCount: z.string().regex(/^[1-9][0-9]{0,17}$/),
    unit: label,
  }),
  commercial: z.strictObject({
    definitionRevisionId: enterpriseUuidSchema,
    period: enterprisePeriodSchema,
    unit,
  }),
})
export const syntheticCompanySettingsSchema = syntheticCompanySelectionSchema.extend({
  preparedAt: z.iso.datetime().optional(),
  format: z.literal('ai-cost-dashboard/synthetic-company-settings'),
  version: z.literal(1),
  purpose: z.literal('synthetic_company_fixed_execution_configuration'),
  syntheticDependency: z.literal(true),
  profile: syntheticCompanyProfileSchema,
  profileHash: hash,
  commercialFeed: z.strictObject({
    organizationId: enterpriseUuidSchema,
    dataMode: z.literal('demo'),
    serviceId: enterpriseUuidSchema,
    definitionRevisionId: enterpriseUuidSchema,
    period: enterprisePeriodSchema,
    unit,
    sourceRevisionId: enterpriseUuidSchema,
    mappingRevisionId: enterpriseUuidSchema,
    mappingPurpose: z.literal('commercial-revenue-json-identity/1'),
    mappingHash: hash,
  }),
})
export const syntheticCompanySettingsCodec: SyntheticCompanySettingsCodec = {
  parse(value) {
    const parsed = syntheticCompanySettingsSchema.safeParse(value)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return parsed.data
  },
}
