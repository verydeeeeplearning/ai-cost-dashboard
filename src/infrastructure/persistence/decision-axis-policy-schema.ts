import { z } from 'zod'
import { enterpriseUuidSchema, enterprisePeriodSchema } from './enterprise-context-schema'
import { decisionEstimationPolicySchema } from './decision-analysis-model-schema'
import { resolveDecisionAxisScenarios } from '@/domain/enterprise/decision-axis-estimation-policy'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  SYNTHETIC_DECISION_AXIS_POLICY_KEY,
  type DecisionAxisPolicyDocument,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const decimal = z
  .string()
  .max(40)
  .refine((v) => {
    try {
      return !parseEnterpriseDecimal(v).isNegative()
    } catch {
      return false
    }
  })
  .transform((v) => parseEnterpriseDecimal(v).toString())
const axis = z.enum(['wage_multiplier', 'fx_rate', 'gpu_utilization', 'assumption_scenarios'])
export const decisionAxisPolicySchema: z.ZodType<DecisionAxisPolicyDocument> = z
  .strictObject({
    organizationId: enterpriseUuidSchema,
    dataMode: z.literal('demo'),
    caseId: enterpriseUuidSchema,
    caseRevisionId: enterpriseUuidSchema,
    evaluationRunId: enterpriseUuidSchema,
    evaluationFingerprint: hash,
    modelSourceManifestHash: hash,
    format: z.literal('ai-cost-dashboard/decision-axis-policy'),
    version: z.literal(1),
    policyKey: z.literal(SYNTHETIC_DECISION_AXIS_POLICY_KEY),
    serviceId: enterpriseUuidSchema,
    modelId: enterpriseUuidSchema,
    declaredAt: z.iso.datetime({ offset: true }),
    period: enterprisePeriodSchema,
    currency: z.string().regex(/^[A-Z]{3}$/),
    syntheticDependency: z.literal(true),
    axes: z
      .array(
        z.strictObject({
          axis,
          label: z.string().min(1).max(200),
          unit: z.string().min(1).max(100),
          interpretation: z.literal('scenario_range'),
          reason: z.string().min(1).max(2000),
          low: decimal.nullable(),
          base: decimal.nullable(),
          high: decimal.nullable(),
          validDomain: z.strictObject({ min: decimal.nullable(), max: decimal.nullable() }),
          allowed: z.boolean(),
          reasonCode: z
            .string()
            .regex(/^[A-Z][A-Z0-9_]*$/)
            .max(150)
            .nullable(),
        }),
      )
      .length(4),
    scenarios: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(200),
          label: z.string().min(1).max(200),
          demand: decimal,
          wageMultiplier: decimal,
          usdFxRate: decimal.nullable(),
          gpuUtilization: decimal.nullable(),
        }),
      )
      .min(1)
      .max(32),
    verificationChecks: decisionEstimationPolicySchema.shape.checks,
    gpuCapacity: z
      .array(
        z.strictObject({
          alternativeRevisionId: enterpriseUuidSchema,
          unit: z.string().min(1).max(100),
          instanceCount: decimal,
          availableHours: decimal,
          throughputPerInstanceHour: decimal,
          period: enterprisePeriodSchema,
          policyKey: z.string().min(1).max(200),
          definitionKey: z.string().min(1).max(200),
          nativeTcaPin: z
            .strictObject({
              runId: enterpriseUuidSchema,
              fingerprint: hash,
              inputHash: hash,
              resultHash: hash,
              engineArtifactHash: hash.nullable(),
            })
            .nullable(),
        }),
      )
      .max(16),
  })
  .superRefine((v, c) => {
    try {
      resolveDecisionAxisScenarios(
        v,
        v.scenarios.map((s) => s.id),
      )
    } catch {
      c.addIssue({ code: 'custom', message: '가정 범위·허용 조합·필수 확인을 검증해야 합니다.' })
    }
    if (new Set(v.gpuCapacity.map((g) => g.alternativeRevisionId)).size !== v.gpuCapacity.length)
      c.addIssue({ code: 'custom', message: '같은 GPU 대안의 용량 근거를 중복할 수 없습니다.' })
  })
export const decisionAxisPolicyCodec = {
  parse(raw: unknown): DecisionAxisPolicyDocument {
    const result = decisionAxisPolicySchema.safeParse(raw)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return result.data
  },
}
