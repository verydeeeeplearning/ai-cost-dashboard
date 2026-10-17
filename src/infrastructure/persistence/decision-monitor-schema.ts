import { z } from 'zod'
import { assertReviewCondition } from '@/domain/enterprise/review-condition'
import { reduceDecisionWorkSignalOccurrence } from '@/domain/enterprise/decision-work-signal'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
const uuid = z.uuid(),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const metric = z.strictObject({
  kind: z.literal('metric'),
  metric: z.string().min(1).max(128),
  unit: z.string().min(1).max(80),
  period: z.strictObject({
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }),
    timeZone: z.string().min(1).max(80),
  }),
  operator: z.enum(['gt', 'gte', 'lt', 'lte']),
  threshold: z.string().min(1).max(128),
})
export const decisionMonitorSchema: z.ZodType<DecisionMonitorSpecification> = z
  .strictObject({
    organizationId: uuid,
    dataMode: z.enum(['demo', 'customer']),
    id: uuid,
    serviceId: uuid,
    targetRevisionId: uuid,
    conditionRevisionId: uuid,
    conditionPayloadHash: hash,
    causeType: z.enum(['cost_change', 'quality_change']),
    condition: metric,
    majorCondition: metric.nullable(),
    policy: z.strictObject({
      revisionId: uuid,
      payloadHash: hash,
      version: z.literal('decision-work-signal/3'),
      clearAfterMs: z.literal(86400000),
      reopenAfterMs: z.literal(86400000),
      maxNormalGapMs: z.literal(21600000),
    }),
    cohort: z.strictObject({
      populationId: z.string().trim().min(1).max(256),
      cohortId: z.string().trim().min(1).max(256),
      definitionRevisionIds: z.array(uuid).min(1).max(128),
      basis: z.enum(['cohort_complete', 'period_operational']),
    }),
  })
  .superRefine((v, c) => {
    try {
      assertReviewCondition(v.condition)
      if (v.majorCondition) {
        assertReviewCondition(v.majorCondition)
        if (
          v.majorCondition.metric !== v.condition.metric ||
          v.majorCondition.unit !== v.condition.unit ||
          JSON.stringify(v.majorCondition.period) !== JSON.stringify(v.condition.period)
        )
          throw new Error('major scope')
      }
      if (
        new Set(v.cohort.definitionRevisionIds.map((id) => id.toLowerCase())).size !==
          v.cohort.definitionRevisionIds.length ||
        v.policy.revisionId !== v.conditionRevisionId
      )
        throw new Error('pins')
      reduceDecisionWorkSignalOccurrence('validate', v.policy, null, {
        source: { revisionId: v.id, payloadHash: v.policy.payloadHash },
        observedAt: '2026-01-01T00:00:00.000Z',
        match: 'undetermined',
        severity: 'minor',
      })
    } catch {
      c.addIssue({ code: 'custom', message: '고정 monitor 조건과 정책이 유효해야 합니다.' })
    }
  })
