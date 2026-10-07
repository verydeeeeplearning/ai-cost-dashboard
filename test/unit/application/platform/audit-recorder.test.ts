import { describe, expect, it } from 'vitest'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { RequestContext } from '@/application/platform/request-context'
import { createPlatformFakes } from '../../../support/platform-fakes'

const now = new Date('2026-09-01T00:00:00.000Z')
const context: RequestContext = {
  actor: {
    kind: 'user',
    userId: 'user-1',
    verifiedEmail: 'user@example.com',
    memberships: [],
    platformRoles: [],
  },
  requestId: 'request-1',
  now,
}

describe('감사 기록 작성', () => {
  it.each([
    { targetId: '민감한 계약 원문' },
    { afterRevisionId: '5000000' },
    { afterRevisionId: null },
    { reason: '민감한 계약 원문' },
  ])('전사 감사의 대상·개정·사유에 임의 본문을 기록하지 않는다: %j', async (change) => {
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(
        context,
        {
          organizationId: 'org-1',
          action: 'enterprise.service.created',
          targetId: '11111111-1111-4111-8111-111111111111',
          afterRevisionId: '22222222-2222-4222-8222-222222222222',
          details: {
            revisionId: '22222222-2222-4222-8222-222222222222',
            generation: 1,
            dataMode: 'customer',
          },
          ...change,
        },
        {
          append: async (event) => {
            events.push(event)
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it('전사 감사에는 서버가 생성한 ID·상태·개정만 기록한다', async () => {
    const events: NewAuditEvent[] = []
    await recordAuditEvent(
      context,
      {
        organizationId: 'org-1',
        action: 'enterprise.service.created',
        targetId: '11111111-1111-4111-8111-111111111111',
        afterRevisionId: '22222222-2222-4222-8222-222222222222',
        details: {
          revisionId: '22222222-2222-4222-8222-222222222222',
          generation: 1,
          dataMode: 'customer',
        },
      },
      {
        append: async (event) => {
          events.push(event)
        },
      },
    )
    expect(events).toHaveLength(1)
  })

  it.each([
    { revisionId: { privateAmount: '5000000' }, generation: 1, dataMode: 'customer' },
    { revisionId: '5000000', generation: 1, dataMode: 'customer' },
    {
      revisionId: '22222222-2222-4222-8222-222222222222',
      generation: '5000000',
      dataMode: 'customer',
    },
    { revisionId: '22222222-2222-4222-8222-222222222222', generation: 1, dataMode: 'private note' },
    {
      revisionId: '22222222-2222-4222-8222-222222222222',
      generation: 1,
      dataMode: 'customer',
      amount: '5000000',
    },
  ])('허용된 감사 키에도 임의 객체·금액·본문을 기록하지 않는다: %j', async (details) => {
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(
        context,
        {
          organizationId: 'org-1',
          action: 'enterprise.service.created',
          targetId: '11111111-1111-4111-8111-111111111111',
          afterRevisionId: '22222222-2222-4222-8222-222222222222',
          details: details as unknown as NewAuditEvent['details'],
        },
        {
          append: async (event) => {
            events.push(event)
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it('행위자, 요청 ID, 시각을 채운다', async () => {
    const events: NewAuditEvent[] = []
    await recordAuditEvent(
      context,
      {
        organizationId: 'org-1',
        action: 'membership.roles_changed',
        targetId: 'membership-1',
        details: {
          userId: 'user-2',
          rolesBefore: ['viewer'],
          rolesAfter: ['editor'],
          cause: 'admin',
        },
      },
      {
        append: async (event) => {
          events.push(event)
        },
      },
    )
    expect(events).toEqual([
      {
        organizationId: 'org-1',
        actor: { kind: 'user', userId: 'user-1' },
        action: 'membership.roles_changed',
        target: { type: 'membership', id: 'membership-1' },
        requestId: 'request-1',
        beforeRevisionId: null,
        afterRevisionId: null,
        reason: null,
        details: {
          userId: 'user-2',
          rolesBefore: ['viewer'],
          rolesAfter: ['editor'],
          cause: 'admin',
        },
        occurredAt: now,
      },
    ])
  })

  it('details에 이메일 형식의 값이 있으면, 오류다', async () => {
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(
        context,
        {
          organizationId: 'org-1',
          action: 'organization.created',
          targetId: 'org-1',
          details: { kind: 'user@example.com' },
        },
        {
          append: async (event) => {
            events.push(event)
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it('감사 동작 표에 없는 details 항목은 기록하지 않는다', async () => {
    const events: NewAuditEvent[] = []
    await expect(
      recordAuditEvent(
        context,
        {
          organizationId: 'org-1',
          action: 'organization.created',
          targetId: 'org-1',
          details: { kind: 'personal', email: 'hidden@example.com' },
        },
        {
          append: async (event) => {
            events.push(event)
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(events).toEqual([])
  })

  it('익명 행위자의 감사 기록은 거부하고, 시스템 행위자의 출처는 기록한다', async () => {
    const events: NewAuditEvent[] = []
    const log = {
      append: async (event: NewAuditEvent) => {
        events.push(event)
      },
    }
    const input = {
      organizationId: null,
      action: 'user.deleted' as const,
      targetId: 'user-1',
      details: { source: 'clerk_webhook' },
    }
    await expect(
      recordAuditEvent({ ...context, actor: { kind: 'anonymous' } }, input, log),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await recordAuditEvent(
      { ...context, actor: { kind: 'system', source: 'clerk_webhook' } },
      input,
      log,
    )
    expect(events).toHaveLength(1)
    expect(events[0]?.actor).toEqual({ kind: 'system', source: 'clerk_webhook' })
  })

  it('업무 트랜잭션이 실패하면, 감사 기록도 추가하지 않는다', async () => {
    const fakes = createPlatformFakes()
    await expect(
      fakes.unitOfWork.run(async (tx) => {
        await recordAuditEvent(
          context,
          {
            organizationId: 'org-1',
            action: 'organization.created',
            targetId: 'org-1',
            details: { kind: 'personal' },
          },
          tx.audit,
        )
        throw new Error('업무 변경 실패')
      }),
    ).rejects.toThrow('업무 변경 실패')
    expect(fakes.unitOfWork.auditEvents).toEqual([])
  })
})
