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
  requestId: 'workload-mapping-audit-contract',
  now: new Date('2026-10-07T00:00:00Z'),
}
const actions = [
  'enterprise.project_workload_registered',
  'enterprise.workload_binding_revised',
  'enterprise.workload_split_policy_revised',
] as const

describe('업무 매핑 감사와 쓰기 제한', () => {
  it.each(actions)('고정 ID만 기록하고 원문·수량·모드 혼용을 거부한다: %s', async (action) => {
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
        projectId: id,
        projectWorkloadId: id,
        scenarioRevisionId: id,
        revisionId,
        dataMode: 'demo',
        ...(action === 'enterprise.project_workload_registered' ? {} : { generation: 1 }),
      },
    }
    await recordAuditEvent(context, input, log)
    await recordAuditEvent(context, { ...input, beforeRevisionId: revisionId }, log)
    const invalidChanges: readonly Readonly<Record<string, string | number>>[] = [
      { quantity: '100' },
      { source: '고객 원문' },
      { projectWorkloadId: 'template-name' },
      { dataMode: 'public' },
      ...(action === 'enterprise.project_workload_registered' ? [] : [{ generation: 0 }]),
    ]
    for (const change of invalidChanges) {
      await expect(
        recordAuditEvent(context, { ...input, details: { ...input.details, ...change } }, log),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    }
    await expect(
      recordAuditEvent(context, { ...input, afterRevisionId: null }, log),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toHaveLength(2)
  })
  it('명시적으로 켜기 전에는 매핑 저장을 거부하고 다른 기능을 켜지 않는다', () => {
    expect(() =>
      assertEnterpriseWriterEnabled(enterpriseCapabilities(), 'workload_mappings'),
    ).toThrow()
    const enabled = enterpriseCapabilities({ workload_mappings: true })
    expect(() => assertEnterpriseWriterEnabled(enabled, 'workload_mappings')).not.toThrow()
    expect(() => assertEnterpriseWriterEnabled(enabled, 'operations')).toThrow()
    expect(() => assertEnterpriseWriterEnabled(enabled, 'services')).toThrow()
  })
})
