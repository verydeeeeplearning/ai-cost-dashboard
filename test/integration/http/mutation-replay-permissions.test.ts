import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createOrganizationApiRoutes } from '@/infrastructure/http/routes/organization-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createProjectHttpFixture, HTTP_INPUT } from '../../support/project-http'
import { callRoute } from '../../support/http'
import { ORG_ID, SECOND_USER_ID, USER_ID, INVITATION_ID } from '../../support/platform-db'

describe('변경 요청 재전송의 현재 권한', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f.database.close())

  it.each(['organization', 'project', 'scenario', 'budget'] as const)(
    '%s의 변경 뒤 역할을 회수하면, 저장한 성공 본문을 반환하지 않는다',
    async (target) => {
      const project = await f.project(),
        saved = await f.scenario(project.id),
        key = randomUUID()
      await f.role('admin')
      const organization = createOrganizationApiRoutes({
        ...f.deps,
        identityProvider: {
          verifiedProfile: async () => ({
            verifiedEmail: 'member@example.com',
            displayName: '구성원',
          }),
        },
        platformAdminEmails: [],
      })
      const budget = createBudgetApiRoutes(f.deps)
      const send = () => {
        switch (target) {
          case 'organization':
            return callRoute(
              organization.B2,
              f.request(`/api/organizations/${ORG_ID}`, 'PATCH', { name: '변경 조직' }, key),
              { organizationId: ORG_ID },
            )
          case 'project':
            return f.call(
              'D2',
              '/api/projects',
              {},
              'POST',
              { organizationId: ORG_ID, name: '재전송 프로젝트', defaultCurrency: 'USD' },
              key,
            )
          case 'scenario':
            return f.call(
              'D11',
              `/api/scenarios/${saved.scenario.id}/revisions`,
              { scenarioId: saved.scenario.id },
              'POST',
              {
                expectedRevisionId: saved.revision.id,
                input: {
                  ...HTTP_INPUT,
                  periods: HTTP_INPUT.periods.map((row) => ({ ...row, employees: '2001' })),
                },
              },
              key,
            )
          case 'budget':
            return callRoute(
              budget.F2,
              f.request(
                `/api/projects/${project.id}/budget-baselines`,
                'POST',
                { runId: saved.run.id, reason: '승인', expectedCurrentBaselineId: null },
                key,
              ),
              { projectId: project.id },
            )
        }
      }
      const first = await send()
      expect(first.status).toBe(target === 'organization' ? 200 : 201)
      expect(await send()).toMatchObject({ status: first.status, body: first.body })
      await f.role('viewer')
      expect(await send()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    },
  )
  it.each(['accept', 'decline'] as const)(
    '%s 재전송도 현재 확인된 이메일을 비교한다',
    async (action) => {
      await f.role('editor')
      await f.database.client.query(
        "update memberships set status='removed', removed_at=now() where user_id=$1",
        [SECOND_USER_ID],
      )
      await f.database.client.query(
        "insert into invitations (id,organization_id,email,roles,status,invited_by,expires_at) values ($1,$2,'member@example.com',array['viewer'],'pending',$3,'2026-10-05')",
        [INVITATION_ID, ORG_ID, USER_ID],
      )
      let email = 'member@example.com'
      const routes = createOrganizationApiRoutes({
        ...f.deps,
        platformAdminEmails: [],
        identityProvider: {
          verifiedProfile: async () => ({ verifiedEmail: email, displayName: '구성원' }),
        },
      })
      const key = randomUUID()
      const send = () =>
        callRoute(
          routes[action === 'accept' ? 'B10' : 'B11'],
          f.request(`/api/invitations/${INVITATION_ID}/${action}`, 'POST', {}, key),
          { invitationId: INVITATION_ID },
        )
      expect((await send()).status).toBe(200)
      email = 'changed@example.com'
      expect(await send()).toMatchObject({
        status: 403,
        body: { code: 'INVITATION_EMAIL_MISMATCH' },
      })
      if (action === 'accept') {
        email = 'member@example.com'
        await f.database.client.query(
          "update memberships set status='removed', removed_at=now() where user_id=$1",
          [SECOND_USER_ID],
        )
        expect(await send()).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
      }
    },
  )
})
