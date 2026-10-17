import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { StoredDecisionWorkSignal } from '@/application/enterprise/ports/decision-work-signal-store'
import { reduceDecisionWorkSignalOccurrence } from '@/domain/enterprise/decision-work-signal'
const uuid = z.uuid(),
  hash = z.string().regex(/^[a-f0-9]{64}$/),
  at = z.iso.datetime({ offset: true }),
  source = z.strictObject({ revisionId: uuid, payloadHash: hash })
const duration = z
  .number()
  .int()
  .min(0)
  .max(366 * 86400000)
const base = z.strictObject({
  organizationId: uuid,
  dataMode: z.enum(['demo', 'customer']),
  format: z.literal('ai-cost-dashboard/decision-work-signal'),
  version: z.literal(1),
  workItemId: uuid,
  workflowRevisionId: uuid,
  generation: z.number().int().positive(),
  syntheticDependency: z.boolean(),
  serviceId: uuid,
  targetRevisionId: uuid,
  conditionRevisionId: uuid,
  causeRevisionId: uuid,
  policy: z.strictObject({
    revisionId: uuid,
    payloadHash: hash,
    version: z.string().min(1).max(80),
    clearAfterMs: duration,
    reopenAfterMs: duration,
    maxNormalGapMs: duration.positive(),
  }),
  occurrence: z.strictObject({
    bundleKey: z.string().min(1).max(512),
    policyRevisionId: uuid,
    policyHash: hash,
    policyVersion: z.string().min(1).max(80),
    occurrence: z.number().int().positive(),
    status: z.enum(['active', 'deferred', 'cleared']),
    openedAt: at,
    clearedAt: at.nullable(),
    normalSince: at.nullable(),
    deferUntil: at.nullable(),
    lastSample: z.strictObject({
      source,
      observedAt: at,
      match: z.enum(['matched', 'not_matched', 'undetermined']),
      severity: z.enum(['minor', 'major']),
    }),
  }),
  sources: z
    .array(source.extend({ entityId: uuid }))
    .min(1)
    .max(128),
  transition: z.enum([
    'create',
    'merge',
    'clear',
    'resume',
    'suppressed',
    'undetermined',
    'defer',
    'manage',
  ]),
  notify: z.boolean(),
  commandId: uuid.nullable(),
  commandHash: hash.nullable(),
  payloadHash: hash,
})

export const decisionWorkSignalSchema: z.ZodType<StoredDecisionWorkSignal> = z
  .union([
    base,
    base.extend({
      version: z.literal(3),
      monitorId: uuid,
      sampleBindings: z
        .array(
          z.strictObject({
            comparisonId: uuid,
            comparisonHash: hash,
            metric: z.string().min(1).max(128),
            economicSampleKey: hash,
            observedAt: at,
          }),
        )
        .min(1)
        .max(128),
      management: z
        .strictObject({
          stateOverride: z
            .enum(['open', 'in_progress', 'waiting', 'resolved', 'dismissed'])
            .nullable(),
          occurrence: z.number().int().positive(),
          commandId: uuid,
          commandHash: hash,
        })
        .optional(),
    }),
    base.extend({
      version: z.literal(2),
      management: z.strictObject({
        stateOverride: z
          .enum(['open', 'in_progress', 'waiting', 'resolved', 'dismissed'])
          .nullable(),
        occurrence: z.number().int().positive(),
        commandId: uuid,
        commandHash: hash,
      }),
    }),
  ])
  .superRefine((v, c) => {
    if (
      v.version === 3 &&
      (v.sampleBindings?.length !== v.sources.length ||
        v.sources.some(
          (s) =>
            !v.sampleBindings?.some(
              (b) =>
                b.comparisonId === s.revisionId &&
                b.comparisonHash === s.payloadHash &&
                s.entityId === s.revisionId,
            ),
        ) ||
        !v.sampleBindings?.some(
          (b) =>
            b.comparisonId === v.occurrence.lastSample.source.revisionId &&
            b.observedAt === v.occurrence.lastSample.observedAt,
        ))
    )
      c.addIssue({
        code: 'custom',
        message: '비교 sample의 실제 관측시각과 원천을 고정해야 합니다.',
      })
    if (v.version === 1 && v.transition === 'manage')
      c.addIssue({ code: 'custom', message: '관리 상태는 version 2로 저장합니다.' })
    try {
      reduceDecisionWorkSignalOccurrence(
        v.occurrence.bundleKey,
        v.policy,
        v.occurrence,
        v.occurrence.lastSample,
      )
    } catch {
      c.addIssue({ code: 'custom', message: '고정 신호 상태가 유효하지 않습니다.' })
    }
    if (
      (v.commandId === null) !== (v.commandHash === null) ||
      new Set(v.sources.map((s) => s.entityId)).size !== v.sources.length ||
      !v.sources.some(
        (s) =>
          s.revisionId === v.occurrence.lastSample.source.revisionId &&
          s.payloadHash === v.occurrence.lastSample.source.payloadHash,
      )
    )
      c.addIssue({ code: 'custom', message: '고정 원천과 명령이 일치해야 합니다.' })
  })
export function decisionWorkSignalHash(v: StoredDecisionWorkSignal) {
  const { payloadHash, ...body } = v
  void payloadHash
  return createHash('sha256').update(canonicalJson(body)).digest('hex')
}
