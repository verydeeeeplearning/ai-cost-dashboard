import { describe, expect, it, vi } from 'vitest'
import { ListAuditEvents } from '@/application/platform/use-cases/organizations/list-audit-events'
import type { ActivityRecord } from '@/application/platform/ports/activity-reader'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import {
  createProjectFakes,
  PROJECT_ORG,
  PROJECT_USER,
} from '../../../../../support/platform-project-fakes'

it('감사 기록, 개정본과 계산 기록을 같은 조회에서 반환하고, 표시 이름을 채운다', async () => {
  const f = createProjectFakes()
  const project = f.seedProject()
  const events: ActivityRecord[] = [
    {
      id: 'run-one',
      origin: 'calculation',
      action: 'calculation.completed',
      actor: { kind: 'user', userId: PROJECT_USER },
      target: { type: 'project', id: project.id },
      beforeRevisionId: null,
      afterRevisionId: 'revision-one',
      reason: null,
      details: {},
      requestId: 'request-run',
      occurredAt: '2026-09-28T00:00:02.000000Z',
    },
    {
      id: 'revision-one',
      origin: 'revision',
      action: 'scenario.revision_saved',
      actor: { kind: 'user', userId: PROJECT_USER },
      target: { type: 'project', id: project.id },
      beforeRevisionId: null,
      afterRevisionId: 'revision-one',
      reason: null,
      details: {},
      requestId: 'request-revision',
      occurredAt: '2026-09-28T00:00:01.000000Z',
    },
  ]
  const list = vi.fn().mockResolvedValue(events)
  const unitOfWork: UnitOfWork<ProjectTransactionalPorts> = {
    run: (work) => f.unitOfWork.run((tx) => work({ ...tx, activities: { list } })),
  }
  const result = await new ListAuditEvents(unitOfWork).execute(f.context, PROJECT_ORG, {
    limit: 50,
  })
  expect(result.map((row) => row.origin)).toEqual(['calculation', 'revision'])
  expect(result[0]).toMatchObject({
    actor: { user: { displayName: '작성자' } },
    target: { label: '도입 계획' },
  })
  expect(list).toHaveBeenCalledWith(PROJECT_ORG, { limit: 50 })
})

describe('합친 이력의 동작 묶음', () => {
  it.each(['scenario', 'calculation'] as const)(
    '%s 묶음은 합친 이력 저장소에 전달한다',
    async (group) => {
      const f = createProjectFakes()
      const list = vi.fn().mockResolvedValue([])
      const unitOfWork: UnitOfWork<ProjectTransactionalPorts> = {
        run: (work) => f.unitOfWork.run((tx) => work({ ...tx, activities: { list } })),
      }
      await new ListAuditEvents(unitOfWork).execute(f.context, PROJECT_ORG, { limit: 50, group })
      expect(list).toHaveBeenCalledWith(PROJECT_ORG, { limit: 50, group })
    },
  )
})
