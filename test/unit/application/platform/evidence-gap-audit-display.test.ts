import { describe, expect, it, vi } from 'vitest'
import { ListAuditEvents } from '@/application/platform/use-cases/organizations/list-audit-events'
import type { ActivityRecord } from '@/application/platform/ports/activity-reader'
import type {
  ProjectTransactionalPorts,
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { createProjectFakes, PROJECT_ORG } from '../../../support/platform-project-fakes'

describe('evidence-gap: 감사 표시의 현재 이름과 제한된 대상', () => {
  it.each([
    'organization',
    'invitation',
    'membership',
    'user',
    'project',
    'scenario',
    'enterprise_evidence_source',
  ])(
    '현재 %s 대상이 없으면 과거 표시 이름을 복원하거나 다른 조직에서 찾지 않는다',
    async (type) => {
      const f = createProjectFakes()
      const events: ActivityRecord[] = [
        {
          id: 'audit-gap-' + type,
          origin: 'audit',
          action: 'enterprise.evidence.recorded',
          actor: { kind: 'user', userId: 'missing-audit-author' },
          target: { type, id: 'missing-target' },
          beforeRevisionId: null,
          afterRevisionId: null,
          reason: null,
          details: {},
          requestId: 'evidence-gap',
          occurredAt: '2026-10-07T00:00:00.000Z',
        },
      ]
      const list = vi.fn(async () => events)
      const uow: UnitOfWork<ProjectTransactionalPorts> = {
        run: (work) => f.unitOfWork.run((tx) => work({ ...tx, activities: { list } })),
      }
      const result = await new ListAuditEvents(uow).execute(f.context, PROJECT_ORG, { limit: 50 })
      expect(result).toMatchObject([
        {
          actor: { user: { id: 'missing-audit-author', displayName: null, isDeleted: true } },
          target: { type, id: 'missing-target', label: null },
        },
      ])
      expect(result[0]).not.toHaveProperty('email')
      expect(list).toHaveBeenCalledWith(PROJECT_ORG, { limit: 50 })
    },
  )
  it('구형 감사 저장소의 calculation 요청은 감사 행을 계산 이력으로 대신 반환하지 않는다', async () => {
    const f = createProjectFakes(),
      list = vi.fn(async () => [])
    const uow: UnitOfWork<ProjectTransactionalPorts> = {
      run: (work) =>
        f.unitOfWork.run((tx) =>
          work({
            ...tx,
            activities: undefined,
            audit: { ...tx.audit, list },
          }),
        ),
    }
    expect(
      await new ListAuditEvents(uow).execute(f.context, PROJECT_ORG, {
        limit: 50,
        group: 'calculation',
      }),
    ).toEqual([])
    expect(list).not.toHaveBeenCalled()
  })
  it('프로젝트 저장소가 없는 신원 UoW는 scenario의 현재 이름을 복원하지 않는다', async () => {
    const f = createProjectFakes()
    const events: ActivityRecord[] = [
      {
        id: 'identity-only',
        origin: 'audit',
        action: 'enterprise.evidence.recorded',
        actor: { kind: 'system', source: 'synthetic' },
        target: { type: 'scenario', id: 'missing-scenario' },
        beforeRevisionId: null,
        afterRevisionId: null,
        reason: null,
        details: {},
        requestId: 'evidence-gap',
        occurredAt: '2026-10-07T00:00:00.000Z',
      },
    ]
    const uow: UnitOfWork<IdentityTransactionalPorts> = {
      run: (work) =>
        f.unitOfWork.run((tx) => {
          const identity = { ...tx }
          Reflect.deleteProperty(identity, 'projects')
          Reflect.deleteProperty(identity, 'scenarios')
          return work({ ...identity, activities: { list: async () => events } })
        }),
    }
    expect(
      await new ListAuditEvents(uow).execute(f.context, PROJECT_ORG, { limit: 50 }),
    ).toMatchObject([
      { actor: { kind: 'system', source: 'synthetic' }, target: { type: 'scenario', label: null } },
    ])
  })
})
