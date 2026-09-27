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
