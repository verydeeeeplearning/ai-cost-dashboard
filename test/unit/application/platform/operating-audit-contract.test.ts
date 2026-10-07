import { describe, expect, it } from 'vitest'
import { recordAuditEvent, type AuditRecordInput } from '@/application/platform/audit-recorder'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { RequestContext } from '@/application/platform/request-context'
import {
  enterpriseCapabilities,
  assertEnterpriseWriterEnabled,
} from '@/application/enterprise/capabilities'

const id = '11111111-1111-4111-8111-111111111111'
const revisionId = '22222222-2222-4222-8222-222222222222'
const context: RequestContext = {
  actor: { kind: 'system', source: 'reference_seed' },
  requestId: 'operating-audit-contract',
  now: new Date('2026-10-07T00:00:00Z'),
}
const actions = [
  'enterprise.operating_model_revised',
  'enterprise.demand_policy_revised',
  'enterprise.redeployment_plan_revised',
  'enterprise.redeployment_event_recorded',
] as const

describe('운영 감사와 저장 capability', () => {
  it.each(actions)('첫 개정 null과 후속 개정을 허용하며 본문을 거부한다: %s', async (action) => {
    const events: NewAuditEvent[] = []
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    const input: AuditRecordInput = {
      organizationId: id,
      action,
      targetId: id,
      beforeRevisionId: null,
      afterRevisionId: revisionId,
      details: {
        serviceId: id,
        revisionId,
        generation: 1,
        dataMode: 'demo',
        ...(action === 'enterprise.redeployment_event_recorded'
          ? { eventId: id, stage: 'planned' }
          : {}),
      },
    }
    await recordAuditEvent(context, input, log)
    await recordAuditEvent(context, { ...input, beforeRevisionId: revisionId }, log)
    const invalidChanges: readonly Readonly<Record<string, string | number>>[] = [
      { amount: '5000000' },
      { serviceId: 'customer@example.com' },
      { generation: 0 },
      { dataMode: 'public' },
    ]
    for (const change of invalidChanges) {
      await expect(
        recordAuditEvent(context, { ...input, details: { ...input.details, ...change } }, log),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    }
    await expect(
      recordAuditEvent(context, { ...input, afterRevisionId: null }, log),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    if (action === 'enterprise.redeployment_event_recorded') {
      for (const stage of ['assignment_confirmed', 'executed', 'observed'])
        await recordAuditEvent(context, { ...input, details: { ...input.details, stage } }, log)
      await expect(
        recordAuditEvent(
          context,
          { ...input, details: { ...input.details, stage: 'calculation_run' } },
          log,
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(events).toHaveLength(5)
    } else expect(events).toHaveLength(2)
  })
  it('명시적으로 켜기 전 운영 신규 저장을 거부한다', () => {
    expect(() => assertEnterpriseWriterEnabled(enterpriseCapabilities(), 'operations')).toThrow()
    expect(() =>
      assertEnterpriseWriterEnabled(enterpriseCapabilities({ operations: true }), 'operations'),
    ).not.toThrow()
  })
})
