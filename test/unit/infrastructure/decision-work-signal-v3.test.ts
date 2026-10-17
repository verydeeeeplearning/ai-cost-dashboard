import { describe, it, expect } from 'vitest'
import { decisionWorkSignalSchema } from '@/infrastructure/persistence/decision-work-signal-schema'
import { decisionMonitorSchema } from '@/infrastructure/persistence/decision-monitor-schema'
import { FixedSyntheticDecisionMonitorFeed } from '@/infrastructure/enterprise/synthetic-decision-monitor-feed'
import { reduceDecisionWorkSignalOccurrence } from '@/domain/enterprise/decision-work-signal'
import {
  isValidEnterpriseAuditDetails,
  isValidEnterpriseAuditReferences,
} from '@/domain/platform/audit/audit-action'
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const hash = 'a'.repeat(64),
  observedAt = '2026-11-01T00:00:00.000Z'
const source = { revisionId: id(8), payloadHash: hash }
const policy = {
  revisionId: id(6),
  payloadHash: hash,
  version: 'decision-work-signal/3',
  clearAfterMs: 86400000,
  reopenAfterMs: 86400000,
  maxNormalGapMs: 21600000,
}
const occurrence = reduceDecisionWorkSignalOccurrence('fixed', policy, null, {
  source,
  observedAt,
  match: 'matched',
  severity: 'minor',
}).state!
const v = {
  organizationId: id(1),
  dataMode: 'demo',
  format: 'ai-cost-dashboard/decision-work-signal',
  version: 3,
  monitorId: id(2),
  workItemId: id(3),
  workflowRevisionId: id(4),
  generation: 1,
  syntheticDependency: true,
  serviceId: id(5),
  targetRevisionId: id(7),
  conditionRevisionId: id(6),
  causeRevisionId: id(7),
  policy,
  occurrence,
  sources: [{ ...source, entityId: source.revisionId }],
  sampleBindings: [
    {
      comparisonId: source.revisionId,
      comparisonHash: hash,
      metric: 'cost_delta',
      economicSampleKey: hash,
      observedAt,
    },
  ],
  transition: 'create',
  notify: true,
  commandId: null,
  commandHash: null,
  payloadHash: hash,
}
describe('비교 관측을 고정한 work signal version 3', () => {
  it('서버 feed는 명시 cohort와 버전 고정 설정을 보존하고 첫 조회나 외부 수정에 따르지 않습니다', async () => {
    const period = { start: observedAt, end: '2026-12-01T00:00:00.000Z', timeZone: 'Asia/Seoul' }
    const condition = {
      kind: 'metric' as const,
      metric: 'cost_delta',
      unit: 'KRW',
      period,
      operator: 'gt' as const,
      threshold: '100',
    }
    const specification = {
      organizationId: id(1),
      dataMode: 'demo' as const,
      id: id(2),
      serviceId: id(5),
      targetRevisionId: id(7),
      conditionRevisionId: id(6),
      conditionPayloadHash: hash,
      causeType: 'cost_change' as const,
      condition,
      majorCondition: null,
      policy,
      cohort: {
        populationId: 'support-all',
        cohortId: 'cohort-november',
        definitionRevisionIds: [id(10)],
        basis: 'cohort_complete' as const,
      },
    }
    expect(decisionMonitorSchema.safeParse(specification).success).toBe(true)
    const feed = new FixedSyntheticDecisionMonitorFeed([
      { feedId: 'company/monitor/1', specifications: [specification] },
    ])
    specification.cohort.populationId = 'changed'
    const first = await feed.get({ organizationId: id(1), dataMode: 'demo' }, 'company/monitor/1')
    expect(first[0]!.cohort.populationId).toBe('support-all')
    await expect(
      feed.get({ organizationId: id(9), dataMode: 'demo' }, 'company/monitor/1'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      feed.get({ organizationId: id(1), dataMode: 'demo' }, 'company/monitor/latest'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(
      decisionMonitorSchema.safeParse({
        ...first[0],
        majorCondition: { ...condition, metric: 'cost_actual' },
      }).success,
    ).toBe(false)
  })
  it('원천 hash·실제 관측시각 binding을 요구하고 과거 version 형식을 보존합니다', () => {
    expect(decisionWorkSignalSchema.safeParse(v).success).toBe(true)
    expect(
      decisionWorkSignalSchema.safeParse({
        ...v,
        sampleBindings: [{ ...v.sampleBindings[0]!, observedAt: '2026-11-02T00:00:00.000Z' }],
      }).success,
    ).toBe(false)
    expect(
      decisionWorkSignalSchema.safeParse({
        ...v,
        sampleBindings: [{ ...v.sampleBindings[0]!, comparisonHash: 'b'.repeat(64) }],
      }).success,
    ).toBe(false)
    const { monitorId, sampleBindings, ...legacy } = v
    void monitorId
    void sampleBindings
    expect(decisionWorkSignalSchema.safeParse({ ...legacy, version: 1 }).success).toBe(true)
    expect(decisionWorkSignalSchema.safeParse({ ...v, version: 1 }).success).toBe(false)
  })
  it('monitor 감사는 target=after UUID와 합성 표시 및 고정 metadata만 허용합니다', () => {
    const action = 'enterprise.decision_monitor_registered',
      details = { conditionRevisionId: id(6), policyHash: hash, syntheticDependency: true }
    expect(isValidEnterpriseAuditDetails(action, details)).toBe(true)
    expect(isValidEnterpriseAuditDetails(action, { ...details, syntheticDependency: false })).toBe(
      false,
    )
    expect(isValidEnterpriseAuditDetails(action, { ...details, customerName: 'private' })).toBe(
      false,
    )
    expect(
      isValidEnterpriseAuditReferences(action, { targetId: id(2), afterRevisionId: id(2) }),
    ).toBe(true)
    expect(
      isValidEnterpriseAuditReferences(action, { targetId: id(2), afterRevisionId: id(3) }),
    ).toBe(false)
  })
})
