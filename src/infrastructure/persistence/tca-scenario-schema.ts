import { z } from 'zod'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { TCA_POLICY_VERSION } from '@/application/tca/documents'
import { PlatformError } from '@/application/platform/platform-errors'
import { scenarioInputSchema } from './scenario-schema'
import { tcaPublicTailLatencyRequestSchema } from './tca-public-tail-latency-schema'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterpriseQuantitySchema,
} from './enterprise-context-schema'

const code = z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/)
export const tcaOutcomeSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('calculated'),
    quantity: enterpriseQuantitySchema,
    definitionRevisionId: enterpriseUuidSchema,
    cohortComplete: z.boolean(),
    measurementKind: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
    confidence: z.enum(['assumed', 'observed']),
  }),
  z.strictObject({ status: z.enum(['unknown', 'not_applicable']), reasonCode: code }),
])
export const tcaPlanSchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    boundaryRevisionId: enterpriseUuidSchema,
    boundaryHash: z.string().regex(/^[a-f0-9]{64}$/),
    ledgerRevisionId: enterpriseUuidSchema,
    ledgerHash: z.string().regex(/^[a-f0-9]{64}$/),
    policyVersion: z.literal(TCA_POLICY_VERSION),
    outcomeDefinitionRevisionId: enterpriseUuidSchema.nullable(),
    outcome: tcaOutcomeSchema,
    publicTailLatency: tcaPublicTailLatencyRequestSchema.optional(),
  })
  .superRefine((plan, context) => {
    if (
      plan.outcome.status === 'calculated' &&
      plan.outcome.definitionRevisionId !== plan.outcomeDefinitionRevisionId
    )
      context.addIssue({
        code: 'custom',
        path: ['outcomeDefinitionRevisionId'],
        message: '결과 분모의 고정 정의가 일치해야 합니다.',
      })
  })

/** 입력7만 별도 해석한다. 구형 parser의 허용 목록과 변환 의미를 바꾸지 않는다. */
export function parseTcaScenarioInput(raw: unknown): ScenarioInput7 {
  if (
    raw === null ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    !('schemaVersion' in raw) ||
    raw.schemaVersion !== 7 ||
    !('tca' in raw)
  )
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  const { tca, ...base } = raw as Record<string, unknown>
  const parsed = scenarioInputSchema.safeParse({ ...base, schemaVersion: 6 })
  const plan = tcaPlanSchema.safeParse(tca)
  if (!parsed.success || !plan.success) throw new PlatformError('INVALID_SCENARIO')
  return { ...parsed.data, schemaVersion: 7, tca: plan.data }
}
