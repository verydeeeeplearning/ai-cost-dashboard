import { describe, expect, it } from 'vitest'
import { recordAuditEvent, type AuditRecordInput } from '@/application/platform/audit-recorder'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { RequestContext } from '@/application/platform/request-context'

const id = '11111111-1111-4111-8111-111111111111'
const revisionId = '22222222-2222-4222-8222-222222222222'
const context: RequestContext = {
  actor: { kind: 'system', source: 'reference_seed' },
  requestId: 'observation-audit-contract',
  now: new Date('2026-10-07T00:00:00Z'),
}
const actions = [
  'measurement.previewed',
  'measurement.validated',
  'measurement.rejected',
  'measurement.confirmed',
  'measurement.replaced',
  'observation.revised',
  'observation.evaluated',
] as const

describe('관측 감사의 등록된 metadata 계약', () => {
  it.each(actions)('원문 없이 개정과 자료 종류를 기록한다: %s', async (action) => {
    const events: NewAuditEvent[] = []
    const preview = [
      'measurement.previewed',
      'measurement.validated',
      'measurement.rejected',
    ].includes(action)
    const input: AuditRecordInput = {
      organizationId: id,
      action: `enterprise.${action}` as AuditRecordInput['action'],
      targetId: id,
      beforeRevisionId: action === 'measurement.replaced' ? id : null,
      afterRevisionId: preview ? null : revisionId,
      details: {
        revisionId: preview ? null : revisionId,
        generation: action === 'measurement.previewed' ? 0 : 1,
        recordKind: action === 'observation.evaluated' ? 'economic_evaluation' : 'revenue_dataset',
        sourceHash: null,
      },
    }
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    await recordAuditEvent(context, input, log)
    const changes: readonly Readonly<Record<string, string | number>>[] = [
      { recordKind: 'private@customer.example' },
      { sourceHash: '계약 원문' },
      { generation: -1 },
      { amount: '1000' },
    ]
    for (const change of changes) {
      await expect(
        recordAuditEvent(context, { ...input, details: { ...input.details, ...change } }, log),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    }
    expect(events).toHaveLength(1)
  })
  it('TC 실행은 고정 hash와 엔진 표시만 감사한다', async () => {
    const events: NewAuditEvent[] = []
    await recordAuditEvent(
      context,
      {
        organizationId: id,
        action: 'enterprise.tca_evaluated' as AuditRecordInput['action'],
        targetId: id,
        details: {
          runId: id,
          inputHash: 'a'.repeat(64),
          resultHash: 'b'.repeat(64),
          fingerprint: 'c'.repeat(64),
          schemaVersion: 3,
        },
      },
      {
        append: async (event) => {
          events.push(event)
        },
      },
    )
    expect(events[0]?.target.type).toBe('tca_evaluation')
  })
})
