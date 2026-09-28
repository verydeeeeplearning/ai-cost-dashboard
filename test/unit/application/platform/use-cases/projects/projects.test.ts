import { describe, expect, it } from 'vitest'
import { CreateProject } from '@/application/platform/use-cases/projects/create-project'
import { ListProjects } from '@/application/platform/use-cases/projects/list-projects'
import { GetProject } from '@/application/platform/use-cases/projects/get-project'
import { UpdateProject } from '@/application/platform/use-cases/projects/update-project'
import { ArchiveProject } from '@/application/platform/use-cases/projects/archive-project'
import { RestoreProject } from '@/application/platform/use-cases/projects/restore-project'
import {
  createProjectFakes,
  PROJECT_ORG,
  PROJECT_OTHER_ORG,
} from '../../../../../support/platform-project-fakes'

describe('프로젝트 유스케이스', () => {
  it('빈 프로젝트 목록과 현재 상태의 반복 복원, 긴 보관 사유를 확인한다', async () => {
    const f = createProjectFakes()
    expect((await new ListProjects(f.unitOfWork).execute(f.context, { limit: 50 })).items).toEqual(
      [],
    )
    const project = f.seedProject()
    expect(await new RestoreProject(f.unitOfWork).execute(f.context, project.id)).toMatchObject({
      id: project.id,
      status: 'active',
    })
    expect(f.identity.auditEvents).toHaveLength(0)
    await expect(
      new ArchiveProject(f.unitOfWork).execute(f.context, project.id, '가'.repeat(501)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('지원하지 않는 통화는 생성과 변경에서 거부한다', async () => {
    const f = createProjectFakes()
    await expect(
      new CreateProject({ unitOfWork: f.unitOfWork, ids: f.ids }).execute(f.context, {
        organizationId: PROJECT_ORG,
        name: '계획',
        defaultCurrency: 'EUR' as 'USD',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const project = f.seedProject()
    await expect(
      new UpdateProject(f.unitOfWork).execute(f.context, project.id, {
        defaultCurrency: 'EUR' as 'USD',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.state.projects[0]!.defaultCurrency).toBe('USD')
  })

  it('요청 시작 뒤 쓰기 역할을 제거하면, 오래된 행위자 역할로 변경할 수 없다', async () => {
    const f = createProjectFakes()
    const project = f.seedProject()
    f.identity.memberships[0] = { ...f.identity.memberships[0]!, roles: ['viewer'] }
    await expect(
      new UpdateProject(f.unitOfWork).execute(f.context, project.id, { name: '변경' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.state.projects[0]!.name).toBe('도입 계획')
  })

  it('잘못된 페이지 크기와 상태, 익명 조회를 거부한다', async () => {
    const f = createProjectFakes()
    const list = new ListProjects(f.unitOfWork)
    await expect(list.execute(f.context, { limit: 0 })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(
      list.execute({ ...f.context, actor: { kind: 'anonymous' } }, { limit: 50 }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(
      list.execute(f.context, { limit: 50, status: 'invalid' as 'active' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('이름과 설명을 정규화해 만들고, 감사 기록과 승인 예산 기본값을 반환한다', async () => {
    const f = createProjectFakes()
    const result = await new CreateProject({ unitOfWork: f.unitOfWork, ids: f.ids }).execute(
      f.context,
      {
        organizationId: PROJECT_ORG,
        name: ' 도입 계획 ',
        purpose: ' 비용 확인 ',
        client: ' 영업 ',
        defaultCurrency: 'KRW',
      },
    )
    expect(result).toMatchObject({
      name: '도입 계획',
      purpose: '비용 확인',
      client: '영업',
      defaultCurrency: 'KRW',
      currentBaseline: null,
      scenarioCount: { active: 0, archived: 0 },
    })
    expect(f.identity.auditEvents).toEqual([
      expect.objectContaining({
        action: 'project.created',
        target: { type: 'project', id: result.id },
      }),
    ])
  })

  it('조회자는 읽을 수 있지만, 프로젝트를 만들거나 변경할 수 없다', async () => {
    const f = createProjectFakes(['viewer'])
    const project = f.seedProject()
    expect(await new GetProject(f.unitOfWork).execute(f.context, project.id)).toMatchObject({
      id: project.id,
    })
    const list = await new ListProjects(f.unitOfWork).execute(f.context, { limit: 50 })
    expect(list.items).toHaveLength(1)
    await expect(
      new CreateProject({ unitOfWork: f.unitOfWork, ids: f.ids }).execute(f.context, {
        organizationId: PROJECT_ORG,
        name: '계획',
        defaultCurrency: 'USD',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      new UpdateProject(f.unitOfWork).execute(f.context, project.id, { name: '수정' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('다른 조직의 프로젝트와 지정한 조직은 NOT_FOUND다', async () => {
    const f = createProjectFakes()
    const other = { ...f.seedProject(), id: f.ids.next(), organizationId: PROJECT_OTHER_ORG }
    f.state.projects.push(other)
    await expect(new GetProject(f.unitOfWork).execute(f.context, other.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(
      new ListProjects(f.unitOfWork).execute(f.context, {
        organizationId: PROJECT_OTHER_ORG,
        limit: 50,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('프로젝트 보관은 반복해도 감사 기록이 1개이고, 변경을 거부하며, 복원 뒤 변경할 수 있다', async () => {
    const f = createProjectFakes()
    const project = f.seedProject()
    const archive = new ArchiveProject(f.unitOfWork)
    await archive.execute(f.context, project.id, ' 검토 종료 ')
    await archive.execute(f.context, project.id)
    expect(
      f.identity.auditEvents.filter((event) => event.action === 'project.archived'),
    ).toHaveLength(1)
    expect(f.identity.auditEvents[0]!.reason).toBe('검토 종료')
    await expect(
      new UpdateProject(f.unitOfWork).execute(f.context, project.id, { purpose: '변경' }),
    ).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' })
    expect(
      (await new ListProjects(f.unitOfWork).execute(f.context, { status: 'archived', limit: 50 }))
        .items,
    ).toHaveLength(1)
    await new RestoreProject(f.unitOfWork).execute(f.context, project.id)
    const updated = await new UpdateProject(f.unitOfWork).execute(f.context, project.id, {
      purpose: ' 새 목적 ',
    })
    expect(updated).toMatchObject({ status: 'active', purpose: '새 목적', archivedAt: null })
    expect(f.identity.auditEvents.at(-1)).toMatchObject({
      action: 'project.updated',
      details: { fields: ['purpose'] },
    })
  })

  it('보관한 프로젝트도 50개 한도에 포함하고, 잘못된 필드와 빈 변경을 거부한다', async () => {
    const f = createProjectFakes()
    for (let index = 0; index < 50; index++) {
      const row = f.seedProject()
      f.state.projects[f.state.projects.length - 1] = { ...row, status: 'archived' }
    }
    await expect(
      new CreateProject({ unitOfWork: f.unitOfWork, ids: f.ids }).execute(f.context, {
        organizationId: PROJECT_ORG,
        name: '초과',
        defaultCurrency: 'USD',
      }),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
    const project = f.state.projects[0]!
    await expect(
      new UpdateProject(f.unitOfWork).execute(f.context, project.id, {}),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const fresh = createProjectFakes()
    await expect(
      new CreateProject({ unitOfWork: fresh.unitOfWork, ids: fresh.ids }).execute(fresh.context, {
        organizationId: PROJECT_ORG,
        name: ' ',
        defaultCurrency: 'USD',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})
