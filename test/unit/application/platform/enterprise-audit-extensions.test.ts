import { describe, expect, it } from 'vitest'
import { recordAuditEvent, type AuditRecordInput } from '@/application/platform/audit-recorder'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { RequestContext } from '@/application/platform/request-context'

const targetId = '11111111-1111-4111-8111-111111111111'
const revisionId = '22222222-2222-4222-8222-222222222222'
const context: RequestContext = {
  actor: { kind: 'system', source: 'reference_seed' },
  requestId: 'audit-contract-test',
  now: new Date('2026-10-07T00:00:00Z'),
}
const evidence = [
  'source_created',
  'recorded',
  'source_revised',
  'state_changed',
  'rights_reviewed',
  'applicability_recorded',
] as const
const investments = [
  'resource_pool',
  'resource_usage',
  'resource_allocation',
  'commercial_contract',
  'capital_plan',
  'portfolio',
] as const
const revisionActions = [
  ...evidence.map((action) => `enterprise.evidence.${action}`),
  ...investments.map((target) => `enterprise.${target}_revised`),
]
function revisionInput(action: string, change: Partial<AuditRecordInput> = {}): AuditRecordInput {
  return {
    organizationId: targetId,
    action: action as AuditRecordInput['action'],
    targetId,
    beforeRevisionId: null,
    afterRevisionId: revisionId,
    details: {
      revisionId,
      generation: 1,
      dataMode: action.includes('.evidence.') ? 'public' : 'demo',
      ...(action.includes('.evidence.') ? { reasonCode: 'PUBLIC_SOURCE_REGISTERED' } : {}),
    },
    ...change,
  }
}

describe('투자·근거 감사 입력 경계', () => {
  it('원장 첫 개정은 before null을 허용하고 민감한 금액·잘못된 행수·after 누락을 거부한다', async () => {
    const events: NewAuditEvent[] = []
    const input: AuditRecordInput = {
      organizationId: targetId,
      action: 'enterprise.cost_ledger_revised',
      targetId,
      beforeRevisionId: null,
      afterRevisionId: revisionId,
      details: {
        revisionId,
        generation: 1,
        dataMode: 'demo',
        boundaryRevisionId: targetId,
        lineCount: 0,
      },
    }
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    await recordAuditEvent(context, input, log)
    for (const invalid of [
      { ...input, afterRevisionId: null },
      { ...input, details: { ...input.details, amount: '5000000' } },
      { ...input, details: { ...input.details, lineCount: -1 } },
      { ...input, details: { ...input.details, lineCount: 0.5 } },
    ])
      await expect(recordAuditEvent(context, invalid, log)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ beforeRevisionId: null, afterRevisionId: revisionId })
  })
  it('고정 baseline 분류 개정은 원문 없이 현재 세대와 선택 이전 개정을 감사한다', async () => {
    const events: NewAuditEvent[] = []
    const input: AuditRecordInput = {
      organizationId: targetId,
      action: 'enterprise.baseline_mapping_revised',
      targetId,
      beforeRevisionId: null,
      afterRevisionId: revisionId,
      details: { baselineId: targetId, projectId: targetId, revisionId, generation: 1 },
    }
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    await recordAuditEvent(context, input, log)
    await expect(
      recordAuditEvent(
        context,
        { ...input, details: { ...input.details, amount: '5000000' } },
        log,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toHaveLength(1)
  })

  it('근거 상태 API의 100자 서버 사유 코드를 감사에 보존하고 범위를 넘으면 거부한다', async () => {
    const events: NewAuditEvent[] = []
    const input = revisionInput('enterprise.evidence.state_changed')
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    await recordAuditEvent(
      context,
      { ...input, details: { ...input.details, reasonCode: 'A'.repeat(100) } },
      log,
    )
    await expect(
      recordAuditEvent(
        context,
        { ...input, details: { ...input.details, reasonCode: 'A'.repeat(101) } },
        log,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toHaveLength(1)
  })

  it('최초 소비 개정은 이전 개정 없이 저장하고 변경 후 개정을 필수로 확인한다', async () => {
    const events: NewAuditEvent[] = []
    const input: AuditRecordInput = {
      organizationId: targetId,
      action: 'enterprise.contract_consumption_revised',
      targetId,
      beforeRevisionId: null,
      afterRevisionId: revisionId,
      details: { contractRevisionId: targetId, consumptionRevisionId: revisionId, generation: 1 },
    }
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    await recordAuditEvent(context, input, log)
    await expect(
      recordAuditEvent(context, { ...input, afterRevisionId: null }, log),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ beforeRevisionId: null, afterRevisionId: revisionId })
  })

  it.each(revisionActions)(
    '첫 개정과 후속 개정을 같은 감사 계약으로 기록한다: %s',
    async (action) => {
      const events: NewAuditEvent[] = []
      const log = {
        append: async (event: NewAuditEvent) => {
          events.push(event)
        },
      }
      await recordAuditEvent(context, revisionInput(action), log)
      await recordAuditEvent(context, revisionInput(action, { beforeRevisionId: targetId }), log)
      expect(events).toHaveLength(2)
      expect(events[0]).toMatchObject({ beforeRevisionId: null, afterRevisionId: revisionId })
    },
  )

  it.each(revisionActions)('변경 후 개정이 없으면 저장하지 않는다: %s', async (action) => {
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(context, revisionInput(action, { afterRevisionId: null }), {
        append: async (event) => {
          events.push(event)
        },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it.each<Readonly<Record<string, string | number>>>([
    { reasonCode: 'source@private.example' },
    { reasonCode: '민감한 계약 원문' },
    { generation: 0 },
    { revisionId: '5000000' },
    { amount: '5000000' },
    { dataMode: 'live' },
  ])('근거 감사에 임의 원문·금액·잘못된 상태를 남기지 않는다: %j', async (change) => {
    const input = revisionInput('enterprise.evidence.source_created')
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(
        context,
        { ...input, details: { ...input.details, ...change } },
        {
          append: async (event) => {
            events.push(event)
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it('같은 기간의 예산 연결은 별도 매핑 개정 없이 감사할 수 있다', async () => {
    const events: NewAuditEvent[] = []
    await recordAuditEvent(
      context,
      {
        organizationId: targetId,
        action: 'enterprise.portfolio_budget_linked',
        targetId,
        details: {
          authorizationId: targetId,
          baselineId: revisionId,
          linkId: targetId,
          periodMappingRevisionId: null,
        },
      },
      {
        append: async (event) => {
          events.push(event)
        },
      },
    )
    expect(events[0]?.details.periodMappingRevisionId).toBeNull()
  })
})
