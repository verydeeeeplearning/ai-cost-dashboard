import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import { platformRequest, record, signIn, stringField } from './platform-test-helpers'

test.setTimeout(300_000)

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const CSV_HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id'
const csv = (rows: readonly string[]) => [CSV_HEADER, ...rows].join('\n')

/** 같은 멱등 키로 변경 요청을 다시 보낸다. 역할 회수 뒤의 재전송을 확인하는 데 사용한다. */
async function keyedRequest(
  page: Page,
  method: 'POST' | 'PATCH',
  path: string,
  body: object,
  key: string,
): Promise<{ readonly status: number; readonly body: unknown }> {
  return page.evaluate(
    async ({ method, path, body, key }) => {
      const clerk = (
        window as unknown as { Clerk?: { session?: { getToken: () => Promise<string | null> } } }
      ).Clerk
      const token = await clerk?.session?.getToken()
      if (!token) throw new Error('Clerk 세션 토큰을 찾을 수 없다.')
      const response = await fetch(path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify(body),
      })
      return { status: response.status, body: (await response.json()) as unknown }
    },
    { method, path, body, key },
  )
}

/** 형식 5의 참조 선택에 환율 개정을 고정한 시나리오다. 표시 통화는 KRW다. */
function withFx(
  input: ScenarioInput,
  revisionId: string,
  selection: { rate: string; asOf: string; provider: 'ECB' | 'organization' },
): ScenarioInput {
  return {
    ...input,
    schemaVersion: 5,
    displayCurrency: 'KRW',
    references: {
      publicReleaseId: input.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-01',
      exchangeRateRevisionId: revisionId,
      exchangeRate: selection,
      throughputSelections: [],
    },
  }
}

/**
 * 2C-7단계 7-11의 격리 흐름이다. 2C에서 추가한 조직 보호 경로(실적·청구 연결·매핑·기간·환율·계약·저장 비교)를 다른 조직의
 * 사용자가 호출하면 존재를 알리지 않는 404인지, 자기 조직의 요청에 다른 조직의 프로젝트·예산·환율 개정을 섞으면 거부하는지,
 * 조회자가 실적을 읽지 못하는지, 역할을 회수한 뒤 같은 멱등 키로 재전송해도 저장한 성공 응답을 받지 못하는지 확인한다. 또한
 * 조직 수동 환율을 선택한 새 입력은 공개 링크로 공유하지 못하고, 공개 ECB 환율의 입력은 공유할 수 있는지 확인한다.
 */
test('2C 보호 경로의 다른 조직 ID·혼합 참조·실적 조회자·역할 회수 뒤 재전송·새 입력 공유를 격리한다', async ({
  page,
  browser,
  baseURL,
}) => {
  // Arrange: 조직 A(관리자, 조회자)와 조직 B(다른 조직의 관리자)를 준비한다.
  await signIn(page, process.env.PLATFORM_TEST_ADMIN_EMAIL!)
  const adminId = stringField(
    record((await platformRequest(page, 'GET', '/api/me')).body).user,
    'id',
  )
  const otherContext = await browser.newContext({ baseURL })
  const viewerContext = await browser.newContext({ baseURL })
  try {
    const otherPage = await otherContext.newPage()
    const viewerPage = await viewerContext.newPage()
    await signIn(otherPage, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
    await signIn(viewerPage, process.env.PLATFORM_TEST_VIEWER_EMAIL!)
    const otherId = stringField(
      record((await platformRequest(otherPage, 'GET', '/api/me')).body).user,
      'id',
    )
    const viewerId = stringField(
      record((await platformRequest(viewerPage, 'GET', '/api/me')).body).user,
      'id',
    )
    const organizationA = randomUUID()
    const organizationB = randomUUID()
    const database = new Client({ connectionString: DATABASE_URL })
    await database.connect()
    try {
      for (const [id, name, members] of [
        [
          organizationA,
          '실적 격리 조직 A',
          [
            [adminId, ['admin']],
            [viewerId, ['viewer']],
          ],
        ],
        [organizationB, '실적 격리 조직 B', [[otherId, ['admin']]]],
      ] as const) {
        await database.query(
          "insert into organizations (id, name, kind, created_by) values ($1, $2, 'team', $3)",
          [id, name, members[0]![0]],
        )
        for (const [userId, roles] of members)
          await database.query(
            "insert into memberships (organization_id, user_id, roles, status) values ($1, $2, $3, 'active')",
            [id, userId, roles],
          )
        await database.query(
          'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0)',
          [id],
        )
      }
    } finally {
      await database.end()
    }

    // Arrange: 조직 A의 프로젝트·승인 예산·실적 배치·매핑·기간 대응·수동 환율을 만든다.
    const base = PARITY_SCENARIOS[0]![1]
    const createProject = async (who: Page, organizationId: string, name: string) => {
      const created = await platformRequest(who, 'POST', '/api/projects', {
        organizationId,
        name,
        defaultCurrency: 'USD',
      })
      expect(created.status).toBe(201)
      return stringField(created.body, 'id')
    }
    const saveScenario = async (
      who: Page,
      projectId: string,
      name: string,
      input: ScenarioInput,
    ) => {
      const saved = await platformRequest(who, 'POST', `/api/projects/${projectId}/scenarios`, {
        name,
        input,
      })
      expect(saved.status, name).toBe(201)
      return {
        revisionId: stringField(record(saved.body).revision, 'id'),
        runId: stringField(record(saved.body).run, 'id'),
      }
    }
    const approve = async (who: Page, projectId: string, runId: string) => {
      const approved = await platformRequest(
        who,
        'POST',
        `/api/projects/${projectId}/budget-baselines`,
        {
          runId,
          reason: '실적 격리 기준',
          expectedCurrentBaselineId: null,
        },
      )
      expect(approved.status).toBe(201)
      return stringField(record(approved.body).baseline, 'id')
    }
    const projectA = await createProject(page, organizationA, '보호한 실적 프로젝트 A')
    const savedA = await saveScenario(page, projectA, '보호한 기준안 A', base)
    const baselineA = await approve(page, projectA, savedA.runId)
    const upload = async (who: Page, organizationId: string, rows: readonly string[]) =>
      platformRequest(who, 'POST', `/api/organizations/${organizationId}/billing/imports`, {
        provider: 'openai',
        fileName: 'isolation.csv',
        content: csv(rows),
      })
    const confirmedImport = await upload(page, organizationA, [
      `org-a,2026-09-01,2026-09-02,cost,${randomUUID()},reported_cost,7,USD,charge,proj_a`,
    ])
    expect(confirmedImport.status).toBe(201)
    const confirmedImportBody = record(record(confirmedImport.body).import)
    const confirmed = await platformRequest(
      page,
      'POST',
      `/api/billing/imports/${stringField(confirmedImportBody, 'id')}/confirm`,
      { fileHash: stringField(confirmedImportBody, 'fileHash'), expectedCurrentImportIds: [] },
    )
    expect(confirmed.status).toBe(200)
    const pendingImport = await upload(page, organizationA, [
      `org-a,2026-09-02,2026-09-03,cost,${randomUUID()},reported_cost,3,USD,charge,proj_a`,
    ])
    expect(pendingImport.status).toBe(201)
    const pendingBody = record(record(pendingImport.body).import)
    const pendingId = stringField(pendingBody, 'id')
    const mappingA = await platformRequest(
      page,
      'POST',
      `/api/organizations/${organizationA}/billing/mappings`,
      {
        expectedMappingVersion: 0,
        provider: 'openai',
        externalAccountId: 'org-a',
        dimensionType: 'project',
        dimensionId: 'proj_a',
        projectId: projectA,
        validFrom: '2026-09-01',
      },
    )
    expect(mappingA.status).toBe(201)
    const periods = record(
      (await platformRequest(page, 'GET', `/api/projects/${projectA}/budget-baselines`)).body,
    )
    const periodIds = (
      record(record(periods.current).snapshot).periods as { periodId: string }[]
    ).map(({ periodId }) => periodId)
    const periodBody = (baselineId: string) => ({
      baselineId,
      periods: periodIds.map((periodId, index) => ({
        periodId,
        start: `${2027 + index}-01-01`,
        end: `${2028 + index}-01-01`,
      })),
      costScope: { components: ['charge'], coverage: 'full' },
      conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    })
    const periodMapping = await platformRequest(
      page,
      'POST',
      `/api/projects/${projectA}/actual-periods`,
      periodBody(baselineA),
    )
    expect(periodMapping.status, JSON.stringify(periodMapping.body)).toBe(201)
    const periodMappingA = stringField(periodMapping.body, 'id')
    const manual = await platformRequest(
      page,
      'POST',
      `/api/organizations/${organizationA}/exchange-rates`,
      { from: 'USD', to: 'KRW', rate: '1400', asOf: '2026-09-27', reason: '재무팀 월말 기준' },
    )
    expect(manual.status).toBe(201)
    const manualFxA = stringField(record(manual.body).revision, 'revisionId')

    // Act and Assert: 다른 조직의 사용자가 조직 A의 ID로 2C 보호 경로를 호출하면 모두 404다.
    const o = `/api/organizations/${organizationA}`
    const p = `/api/projects/${projectA}`
    const actualsQuery = `baselineId=${baselineA}&periodMappingId=${periodMappingA}&costKind=reported_cost`
    type Case = readonly [string, 'GET' | 'POST' | 'PATCH', string, object?]
    const cases: readonly Case[] = [
      ['M1', 'GET', `${o}/billing/connections`],
      [
        'M2',
        'POST',
        `${o}/billing/connections`,
        { alias: 'blocked-alias', externalAccountId: 'org-a', allowedDimensions: [] },
      ],
      ['M3', 'PATCH', `/api/billing/connections/${randomUUID()}`, { expectedVersion: 1 }],
      [
        'M4',
        'POST',
        `/api/billing/connections/${randomUUID()}/sync`,
        { start: '2026-09-01', end: '2026-09-02', recordKind: 'cost', expectedVersion: 1 },
      ],
      ['M5L', 'GET', `${o}/billing/imports`],
      [
        'M5',
        'POST',
        `${o}/billing/imports`,
        {
          provider: 'openai',
          fileName: 'blocked.csv',
          content: csv([
            `org-a,2026-09-01,2026-09-02,cost,${randomUUID()},reported_cost,1,USD,charge,proj_a`,
          ]),
        },
      ],
      ['M6', 'GET', `/api/billing/imports/${pendingId}`],
      [
        'M7',
        'POST',
        `/api/billing/imports/${pendingId}/confirm`,
        {
          fileHash: stringField(pendingBody, 'fileHash'),
          expectedCurrentImportIds: [stringField(confirmedImportBody, 'id')],
        },
      ],
      ['M8', 'POST', `/api/billing/imports/${pendingId}/reject`, { reason: '차단해야 하는 반려' }],
      ['M9', 'GET', `${o}/billing/mappings`],
      [
        'M10',
        'POST',
        `${o}/billing/mappings`,
        {
          expectedMappingVersion: 1,
          provider: 'openai',
          externalAccountId: 'org-a',
          dimensionType: 'project',
          dimensionId: 'proj_blocked',
          projectId: projectA,
          validFrom: '2026-09-01',
        },
      ],
      ['M11L', 'GET', `${p}/actual-periods`],
      ['M11', 'POST', `${p}/actual-periods`, periodBody(baselineA)],
      ['M12', 'GET', `${p}/actuals?${actualsQuery}`],
      ['M12F', 'GET', `${p}/actuals?${actualsQuery}&format=json`],
      ['L2', 'GET', `${o}/exchange-rates`],
      [
        'L3',
        'POST',
        `${o}/exchange-rates`,
        { from: 'USD', to: 'KRW', rate: '1500', asOf: '2026-09-28', reason: '차단해야 하는 기준' },
      ],
      [
        'L4',
        'PATCH',
        `${o}/exchange-rate-policy`,
        { expectedRevisionId: null, revisionId: manualFxA },
      ],
      ['P14', 'GET', `${o}/contracts`],
      ['P16', 'GET', `${o}/catalog/current`],
      [
        'J1',
        'POST',
        '/api/comparisons',
        {
          projectId: projectA,
          kind: 'assumption_change',
          baselineRunId: savedA.runId,
          runIds: [savedA.runId, randomUUID()],
        },
      ],
      ['J3', 'GET', `${p}/comparisons`],
      ['J4', 'GET', `${p}/price-updates`],
    ]
    for (const [id, method, path, body] of cases) {
      const response = await platformRequest(otherPage, method, path, body)
      expect(response.status, id).toBe(404)
      expect(record(response.body).code, id).toBe('NOT_FOUND')
    }
    for (const path of [`/projects/${projectA}/actuals`, `/projects/${projectA}`]) {
      await otherPage.goto(path)
      await expect(
        otherPage.getByRole('alert').filter({ hasText: '대상을 찾을 수 없다.' }),
      ).toBeVisible()
      await expect(otherPage.getByText('보호한 실적 프로젝트 A')).toHaveCount(0)
    }

    // Act and Assert: 조직 B의 요청에 조직 A의 프로젝트·예산·환율 개정을 섞으면 거부한다.
    const projectB = await createProject(otherPage, organizationB, '조직 B의 실적 프로젝트')
    const savedB = await saveScenario(otherPage, projectB, '조직 B의 기준안', base)
    const baselineB = await approve(otherPage, projectB, savedB.runId)
    const mixedMapping = await platformRequest(
      otherPage,
      'POST',
      `/api/organizations/${organizationB}/billing/mappings`,
      {
        expectedMappingVersion: 0,
        provider: 'openai',
        externalAccountId: 'org-b',
        dimensionType: 'project',
        dimensionId: 'proj_mixed',
        projectId: projectA,
        validFrom: '2026-09-01',
      },
    )
    expect(mixedMapping.status, 'M10 다른 조직 프로젝트').toBe(404)
    const mixedPeriods = await platformRequest(
      otherPage,
      'POST',
      `/api/projects/${projectB}/actual-periods`,
      periodBody(baselineA),
    )
    expect(mixedPeriods.status, 'M11 다른 조직 예산').toBe(404)
    const mixedActuals = await platformRequest(
      otherPage,
      'GET',
      `/api/projects/${projectB}/actuals?baselineId=${baselineB}&periodMappingId=${periodMappingA}&costKind=reported_cost`,
    )
    expect(mixedActuals.status, 'M12 다른 조직 기간 대응').toBe(404)
    const mixedComparison = await platformRequest(otherPage, 'POST', '/api/comparisons', {
      projectId: projectB,
      kind: 'assumption_change',
      baselineRunId: savedB.runId,
      runIds: [savedB.runId, savedA.runId],
    })
    expect(mixedComparison.status, 'J1 다른 조직 실행').toBe(404)
    const mixedPolicy = await platformRequest(
      otherPage,
      'PATCH',
      `/api/organizations/${organizationB}/exchange-rate-policy`,
      { expectedRevisionId: null, revisionId: manualFxA },
    )
    expect(mixedPolicy.status, 'L4 다른 조직 환율').toBe(422)
    const mixedFx = await platformRequest(
      otherPage,
      'POST',
      `/api/projects/${projectB}/scenarios`,
      {
        name: '다른 조직 환율 견적',
        input: withFx(base, manualFxA, {
          rate: '1400',
          asOf: '2026-09-27',
          provider: 'organization',
        }),
      },
    )
    expect(mixedFx.status, '다른 조직 환율 견적').toBe(422)
    expect(JSON.stringify(mixedFx.body)).toContain('FX_REVISION_NOT_FOUND')
    expect(JSON.stringify(mixedFx.body)).not.toContain('1400')

    // Act and Assert: 조직 A의 조회자는 실적·청구 자료를 읽지 못하고, 화면도 실적을 표시하지 않는다.
    for (const [id, path] of [
      ['M5L', `${o}/billing/imports`],
      ['M6', `/api/billing/imports/${pendingId}`],
      ['M9', `${o}/billing/mappings`],
      ['M11L', `${p}/actual-periods`],
      ['M12', `${p}/actuals?${actualsQuery}`],
      ['M12F', `${p}/actuals?${actualsQuery}&format=csv`],
    ] as const) {
      const response = await platformRequest(viewerPage, 'GET', path)
      expect(response.status, id).toBe(403)
      expect(record(response.body).code, id).toBe('FORBIDDEN')
    }
    const requested: string[] = []
    viewerPage.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.startsWith('/api/')) requested.push(path)
    })
    await viewerPage.goto(`/projects/${projectA}/actuals`)
    await expect(viewerPage.getByText(/실적을 보려면 예산 승인자/)).toBeVisible()
    await expect(viewerPage.getByRole('region', { name: '실적 요약' })).toHaveCount(0)
    await viewerPage.getByRole('tab', { name: '모델·가격·조건 변경' }).click()
    await expect(viewerPage.getByRole('heading', { name: '가격 변경 알림' })).toBeVisible()
    expect(
      requested.filter((path) =>
        /\/billing\/|\/actual-periods$|\/actuals$|\/budget-baselines$/.test(path),
      ),
    ).toEqual([])
    await expect(
      viewerPage.getByRole('link', { name: '이 안의 모델 변경' }).first(),
    ).toHaveAttribute('href', /\/models\?rev=/)

    // Act and Assert: 조직 수동 환율의 새 입력은 공개 링크로 공유하지 못하고, 공개 ECB 환율의 입력은 공유할 수 있다.
    const manualSaved = await saveScenario(
      page,
      projectA,
      '조직 수동 환율 견적',
      withFx(base, manualFxA, { rate: '1400', asOf: '2026-09-27', provider: 'organization' }),
    )
    const blockedLink = await platformRequest(
      page,
      'POST',
      `/api/scenario-revisions/${manualSaved.revisionId}/public-links`,
      { acknowledged: true },
    )
    expect(blockedLink.status).toBe(403)
    expect(record(blockedLink.body).code).toBe('PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN')
    const publicLink = await platformRequest(
      page,
      'POST',
      `/api/scenario-revisions/${savedA.revisionId}/public-links`,
      { acknowledged: true },
    )
    expect(publicLink.status).toBe(201)

    // Act and Assert: 역할을 회수하면, 같은 멱등 키의 재전송도 저장한 성공 응답을 반환하지 않는다.
    const mappingKey = randomUUID()
    const mappingReplay = {
      expectedMappingVersion: 1,
      provider: 'openai',
      externalAccountId: 'org-a',
      dimensionType: 'project',
      dimensionId: 'proj_replay',
      projectId: projectA,
      validFrom: '2026-09-01',
    }
    const rejectKey = randomUUID()
    const sendMapping = () =>
      keyedRequest(page, 'POST', `${o}/billing/mappings`, mappingReplay, mappingKey)
    const sendReject = () =>
      keyedRequest(
        page,
        'POST',
        `/api/billing/imports/${pendingId}/reject`,
        { reason: '재전송 시험 반려' },
        rejectKey,
      )
    const firstMapping = await sendMapping()
    expect(firstMapping.status).toBe(201)
    expect(await sendMapping()).toMatchObject({ status: 201, body: firstMapping.body })
    const firstReject = await sendReject()
    expect(firstReject.status).toBe(200)
    const revoke = new Client({ connectionString: DATABASE_URL })
    await revoke.connect()
    try {
      await revoke.query(
        "update memberships set roles = array['viewer'] where organization_id = $1 and user_id = $2",
        [organizationA, adminId],
      )
    } finally {
      await revoke.end()
    }
    expect(await sendMapping()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect(await sendReject()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect((await platformRequest(page, 'GET', `${o}/billing/mappings`)).status).toBe(403)
  } finally {
    await otherContext.close()
    await viewerContext.close()
  }
})
