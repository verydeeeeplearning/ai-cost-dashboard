import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

test.setTimeout(240_000)
test('다른 조직의 ID는 모든 대상 API·화면에서 404이고, 초대 수락·거절은 403이다', async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const adminId = stringField(
    record((await platformRequest(page, 'GET', '/api/me')).body).user,
    'id',
  )
  const other = await browser.newContext({ baseURL }),
    otherPage = await other.newPage()
  try {
    await signIn(otherPage, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
    const editorId = stringField(
      record((await platformRequest(otherPage, 'GET', '/api/me')).body).user,
      'id',
    )
    const organizationA = randomUUID(),
      organizationB = randomUUID()
    const database = new Client({
      connectionString: 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable',
    })
    await database.connect()
    try {
      // 실제 Clerk 사용자의 앱 ID로 격리된 로컬 조직 2개를 준비한다.
      for (const [id, name, userId, roles] of [
        [organizationA, '보호한 조직 A', adminId, ['admin']],
        [organizationB, '격리한 조직 B', editorId, ['editor']],
      ] as const) {
        await database.query(
          "insert into organizations (id,name,kind,created_by) values ($1,$2,'team',$3)",
          [id, name, userId],
        )
        await database.query(
          "insert into memberships (organization_id,user_id,roles,status) values ($1,$2,$3,'active')",
          [id, userId, roles],
        )
        await database.query(
          'insert into organization_usage (organization_id,revision_count,stored_bytes) values ($1,0,0)',
          [id],
        )
      }
    } finally {
      await database.end()
    }
    const project = await platformRequest(page, 'POST', '/api/projects', {
      organizationId: organizationA,
      name: '보호한 프로젝트 A',
      defaultCurrency: 'USD',
    })
    expect(project.status).toBe(201)
    const projectId = stringField(project.body, 'id'),
      input = PARITY_SCENARIOS[0]![1]
    const saved = await platformRequest(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: '보호한 시나리오 A',
      input,
    })
    expect(saved.status).toBe(201)
    const scenarioId = stringField(record(saved.body).scenario, 'id'),
      revisionId = stringField(record(saved.body).revision, 'id'),
      runId = stringField(record(saved.body).run, 'id')
    const approval = await platformRequest(
      page,
      'POST',
      `/api/projects/${projectId}/budget-baselines`,
      { runId, reason: '조직 차단 확인', expectedCurrentBaselineId: null },
    )
    expect(approval.status).toBe(201)
    const baselineId = stringField(record(approval.body).baseline, 'id')
    const issued = await platformRequest(
      page,
      'POST',
      `/api/scenario-revisions/${revisionId}/public-links`,
      { acknowledged: true },
    )
    expect(issued.status).toBe(201)
    const linkId = stringField(record(issued.body).link, 'id')
    const invite = await platformRequest(
      page,
      'POST',
      `/api/organizations/${organizationA}/invitations`,
      { email: process.env.PLATFORM_TEST_APPROVER_EMAIL, roles: ['viewer'] },
    )
    expect(invite.status).toBe(201)
    const invitationId = stringField(invite.body, 'id')
    const p = `/api/projects/${projectId}`,
      s = `/api/scenarios/${scenarioId}`,
      r = `/api/scenario-revisions/${revisionId}`,
      o = `/api/organizations/${organizationA}`,
      b = `/api/budget-baselines/${baselineId}`,
      c = `/api/calculations/${runId}`
    type Case = readonly [string, 'GET' | 'POST' | 'PATCH' | 'DELETE', string, object?]
    const cases: readonly Case[] = [
      ['B2', 'PATCH', o, { name: '차단해야 하는 변경' }],
      ['B3', 'GET', `${o}/members`],
      ['B4', 'PATCH', `${o}/members/${adminId}`, { roles: ['viewer'] }],
      ['B5', 'DELETE', `${o}/members/${adminId}`, {}],
      ['B6', 'GET', `${o}/invitations`],
      [
        'B7',
        'POST',
        `${o}/invitations`,
        { email: process.env.PLATFORM_TEST_VIEWER_EMAIL, roles: ['viewer'] },
      ],
      ['B8', 'POST', `/api/invitations/${invitationId}/revoke`, {}],
      ['B12', 'GET', `${o}/audit-events`],
      ['D1', 'GET', `/api/projects?organizationId=${organizationA}`],
      [
        'D2',
        'POST',
        '/api/projects',
        { organizationId: organizationA, name: '차단해야 하는 프로젝트', defaultCurrency: 'USD' },
      ],
      ['D3', 'GET', p],
      ['D4', 'PATCH', p, { name: '차단해야 하는 변경' }],
      ['D5', 'POST', `${p}/archive`, {}],
      ['D6', 'POST', `${p}/restore`, {}],
      ['D7', 'GET', `${p}/scenarios`],
      ['D8', 'POST', `${p}/scenarios`, { name: '차단해야 하는 시나리오', input }],
      ['D9', 'GET', s],
      ['D10', 'PATCH', s, { name: '차단해야 하는 변경' }],
      ['D11', 'POST', `${s}/revisions`, { expectedRevisionId: revisionId, input }],
      ['D12', 'GET', `${s}/revisions`],
      ['D13', 'GET', `${s}/revisions/${revisionId}`],
      ['D14', 'GET', r],
      [
        'D15',
        'POST',
        `${s}/fork`,
        { sourceRevisionId: revisionId, purpose: 'copy', name: '차단해야 하는 복제' },
      ],
      ['D16', 'POST', `${s}/archive`, {}],
      ['D17', 'POST', `${s}/restore`, {}],
      ['E1', 'POST', '/api/calculations', { scenarioRevisionId: revisionId }],
      ['E2', 'GET', c],
      ['E3', 'GET', `${c}/report`],
      ['E4', 'GET', `${c}/export?format=json`],
      ['E5', 'GET', `${o}/calculation-failures`],
      ['F1', 'GET', `${p}/budget-baselines`],
      [
        'F2',
        'POST',
        `${p}/budget-baselines`,
        { runId, reason: '차단해야 하는 승인', expectedCurrentBaselineId: null },
      ],
      ['F3', 'POST', `${b}/withdraw`, { reason: '차단해야 하는 철회' }],
      ['F4', 'GET', `${b}/comparison?runId=${runId}`],
      [
        'F5',
        'POST',
        '/api/optimization-experiments',
        {
          baseRevisionId: revisionId,
          name: '차단해야 하는 실험',
          experiments: PARITY_SCENARIOS[6]![1].experiments,
        },
      ],
      ['G1', 'GET', `${r}/public-links`],
      ['G2', 'POST', `${r}/public-links`, { acknowledged: true }],
      ['G3', 'POST', `/api/public-links/${linkId}/revoke`, {}],
      ['G4', 'GET', `${o}/public-links`],
      [
        'H1',
        'POST',
        `${p}/imports`,
        {
          items: [
            { clientId: 'cross-org-import', name: '차단해야 하는 가져오기', scenario: input },
          ],
        },
      ],
    ]
    for (const [id, method, path, body] of cases) {
      const response = await platformRequest(otherPage, method, path, body)
      expect(response.status, id).toBe(404)
      expect(record(response.body).code, id).toBe('NOT_FOUND')
      expect(record(response.body).message, id).toMatch(/^대상을 찾을 수 없다\./)
    }
    for (const action of ['accept', 'decline']) {
      const response = await platformRequest(
        otherPage,
        'POST',
        `/api/invitations/${invitationId}/${action}`,
        {},
      )
      expect(response.status, action).toBe(403)
      expect(record(response.body).code).toBe('INVITATION_EMAIL_MISMATCH')
    }
    const own = await platformRequest(otherPage, 'POST', '/api/projects', {
      organizationId: organizationB,
      name: '조직 B의 프로젝트',
      defaultCurrency: 'USD',
    })
    expect(own.status).toBe(201)
    const ownId = stringField(own.body, 'id')
    const ownSaved = await platformRequest(otherPage, 'POST', `/api/projects/${ownId}/scenarios`, {
      name: '조직 B의 시나리오',
      input,
    })
    expect(ownSaved.status).toBe(201)
    const ownScenario = stringField(record(ownSaved.body).scenario, 'id')
    expect(
      (
        await platformRequest(otherPage, 'POST', `/api/scenarios/${ownScenario}/fork`, {
          sourceRevisionId: revisionId,
          purpose: 'copy',
          name: '다른 조직의 개정 복제',
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await platformRequest(
          otherPage,
          'GET',
          `/api/scenarios/${ownScenario}/revisions/${revisionId}`,
        )
      ).status,
    ).toBe(404)
    for (const path of [
      `/projects/${projectId}`,
      `/projects/${projectId}/scenarios/${scenarioId}`,
      `/projects/${projectId}/budget`,
      `/calculations/${runId}/report`,
    ]) {
      await otherPage.goto(path)
      await expect(
        otherPage.getByRole('alert').filter({ hasText: '대상을 찾을 수 없다.' }),
      ).toBeVisible()
      await expect(otherPage.getByText('보호한 시나리오 A', { exact: true })).toHaveCount(0)
    }
    expect((await platformRequest(page, 'GET', `${o}/members`)).status).toBe(200)
    expect(stringField((await platformRequest(page, 'GET', p)).body, 'name')).toBe(
      '보호한 프로젝트 A',
    )
    expect(
      record((await platformRequest(page, 'GET', `${p}/budget-baselines`)).body).current,
    ).toMatchObject({ id: baselineId, status: 'approved' })
  } finally {
    await other.close()
  }
})
