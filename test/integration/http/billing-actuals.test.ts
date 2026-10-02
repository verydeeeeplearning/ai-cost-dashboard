import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import { createBillingApiRoutes } from '@/infrastructure/http/routes/billing-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID } from '../../support/platform-db'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>

const CSV = [
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id',
  'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,12.5,USD,charge,proj_a',
  'acct,2026-09-02,2026-09-03,cost,r2,reported_cost,4,USD,charge,proj_b',
].join('\n')
const DAY_MS = 86_400_000

describe('실적 매핑·기간 대응·예산 대비 실적 API M9~M12(2C 7-8, Task 7.23)', () => {
  let f: Fixture
  let routes: ReturnType<typeof createBillingApiRoutes>
  let projectId: string
  let baseline: ApproveBaselineDto['baseline']
  let queries: string[]

  beforeEach(async () => {
    queries = []
    f = await createProjectHttpFixture((query) => queries.push(query))
    routes = createBillingApiRoutes(f.deps)
    projectId = (await f.project()).id
    const saved = await f.scenario(projectId)
    const approved = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request(`/api/projects/${projectId}/budget-baselines`, 'POST', {
        runId: saved.run.id,
        reason: '실적 비교 기준',
        expectedCurrentBaselineId: null,
      }),
      { projectId },
    )
    baseline = (approved.body as ApproveBaselineDto).baseline
    const created = await callRoute(
      routes.M5,
      f.request(`/api/organizations/${ORG_ID}/billing/imports`, 'POST', {
        provider: 'openai',
        fileName: 'billing.csv',
        content: CSV,
      }),
      { organizationId: ORG_ID },
    )
    const detail = created.body as { import: { id: string; fileHash: string } }
    await callRoute(
      routes.M7,
      f.request(`/api/billing/imports/${detail.import.id}/confirm`, 'POST', {
        fileHash: detail.import.fileHash,
        expectedCurrentImportIds: [],
      }),
      { importId: detail.import.id },
    )
  })
  afterEach(async () => f.database.close())

  const m9 = () =>
    callRoute(routes.M9, f.request(`/api/organizations/${ORG_ID}/billing/mappings`), {
      organizationId: ORG_ID,
    })
  const m10 = (body: unknown) =>
    callRoute(
      routes.M10,
      f.request(`/api/organizations/${ORG_ID}/billing/mappings`, 'POST', body),
      { organizationId: ORG_ID },
    )
  const m11 = (body: unknown, key: string = randomUUID()) =>
    callRoute(
      routes.M11,
      f.request(`/api/projects/${projectId}/actual-periods`, 'POST', body, key),
      { projectId },
    )
  const m11l = () =>
    callRoute(
      routes.M11L,
      f.request(`/api/projects/${projectId}/actual-periods?baselineId=${baseline.id}`),
      { projectId },
    )
  const m12 = (query: string) =>
    callRoute(routes.M12, f.request(`/api/projects/${projectId}/actuals?${query}`), { projectId })
  /** 첫 기간은 2026-09-01부터 2일이고, 다음 기간은 365일씩 이어진다. */
  const periods = () =>
    baseline.snapshot.periods.map((period, index) => {
      const start = index === 0 ? 0 : 2 + (index - 1) * 365
      const end = index === 0 ? 2 : 2 + index * 365
      const date = (offset: number) =>
        new Date(Date.parse('2026-09-01T00:00:00Z') + offset * DAY_MS).toISOString().slice(0, 10)
      return { periodId: period.periodId, start: date(start), end: date(end) }
    })

  it('매핑을 만들고(201) 미배분 차원을 조회하며, 기간 대응은 같은 멱등 키로 1개만 만들고, 예산 대비 실적을 캐시하지 않고 반환한다', async () => {
    // Arrange
    const periodBody = {
      baselineId: baseline.id,
      expectedMappingId: null,
      periods: periods(),
      costScope: { components: ['charge', 'credit'], coverage: 'full' },
      conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    }
    const key = randomUUID()

    // Act
    const mapping = await m10({
      expectedMappingVersion: 0,
      provider: 'openai',
      externalAccountId: 'acct',
      dimensionType: 'project',
      dimensionId: 'proj_a',
      projectId,
      validFrom: '2026-09-01',
    })
    const listed = await m9()
    const created = await m11(periodBody, key)
    const replayed = await m11(periodBody, key)
    const list = await m11l()
    const periodMappingId = (created.body as { id: string }).id
    const actuals = await m12(
      `baselineId=${baseline.id}&periodMappingId=${periodMappingId}&costKind=reported_cost`,
    )

    // Assert
    expect(mapping.status).toBe(201)
    expect(listed.status).toBe(200)
    expect(listed.headers.get('Cache-Control')).toBe('private, no-store')
    expect(listed.body).toMatchObject({
      version: 1,
      unmapped: [{ dimensionId: 'proj_b', costs: [{ amount: '4' }] }],
    })
    expect(created.status).toBe(201)
    expect(replayed.body).toEqual(created.body)
    expect((list.body as { items: unknown[] }).items).toHaveLength(1)
    expect(actuals.status).toBe(200)
    expect(actuals.headers.get('Cache-Control')).toBe('private, no-store')
    expect(actuals.body).toMatchObject({
      periodMappingId,
      costKind: 'reported_cost',
      unallocated: [{ currency: 'USD', amount: '4' }],
    })
    // 첫 기간만 끝났고, 나머지 기간은 진행 중이거나 미래이므로 차이를 계산하지 않는다.
    const [first, ...later] = (
      actuals.body as { periods: { status: string; difference: string | null }[] }
    ).periods
    expect(first).toMatchObject({
      status: 'complete',
      actuals: [{ currency: 'USD', amount: '12.5' }],
    })
    expect(later.map(({ difference }) => difference)).toEqual(later.map(() => null))
  })

  it('M12의 format=csv·json은 같은 DTO를 내려받기 파일로 반환하고, CSV에는 자료 ID·범위 기준과 수식 보호를 적용한다', async () => {
    // Arrange
    await m10({
      expectedMappingVersion: 0,
      provider: 'openai',
      externalAccountId: 'acct',
      dimensionType: 'project',
      dimensionId: 'proj_a',
      projectId,
      validFrom: '2026-09-01',
    })
    const created = await m11({
      baselineId: baseline.id,
      periods: periods(),
      costScope: { components: ['charge'], coverage: 'full' },
      conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    })
    const query = `baselineId=${baseline.id}&periodMappingId=${(created.body as { id: string }).id}&costKind=reported_cost`
    const download = async (format: string, expectedFingerprint?: string) => {
      const response = await routes.M12(
        f.request(
          `/api/projects/${projectId}/actuals?${query}&format=${format}${expectedFingerprint === undefined ? '' : `&expectedFingerprint=${expectedFingerprint}`}`,
        ),
        { params: Promise.resolve({ projectId }) },
      )
      return { response, text: await response.text() }
    }

    // Act
    const screen = await m12(query)
    const fingerprint = (screen.body as { dataFingerprint: string }).dataFingerprint
    const missing = await download('csv')
    expect(missing.response.status).toBe(428)
    expect(missing.response.headers.has('Content-Disposition')).toBe(false)
    queries.length = 0
    const csv = await download('csv', fingerprint)
    expect(queries.filter((query) => query.includes('sum(r.amount)'))).toHaveLength(1)
    const json = await download('json', fingerprint)
    const stale = await download('csv', '0'.repeat(64))
    expect(stale.response.status).toBe(409)
    expect(stale.response.headers.has('Content-Disposition')).toBe(false)
    expect((await download('json', 'invalid-fingerprint')).response.status).toBe(422)
    const bad = await download('xlsx')

    // Assert
    expect(csv.response.status).toBe(200)
    expect(csv.response.headers.get('Content-Type')).toContain('text/csv')
    expect(csv.response.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename=".+\.csv"$/,
    )
    expect(csv.response.headers.get('Cache-Control')).toBe('private, no-store')
    const summary = screen.body as { importIds: string[] }
    expect(csv.text).toContain('미배분')
    expect(csv.text).toContain(summary.importIds[0])
    expect(json.response.headers.get('Content-Disposition')).toMatch(/\.json"$/)
    expect(JSON.parse(json.text)).toEqual(screen.body)
    expect(bad.response.status).toBe(422)
    const corrected = await callRoute(
      routes.M5,
      f.request(`/api/organizations/${ORG_ID}/billing/imports`, 'POST', {
        provider: 'openai',
        fileName: 'corrected.csv',
        content: CSV.replace('12.5,USD', '20,USD'),
      }),
      { organizationId: ORG_ID },
    )
    const replacement = corrected.body as { import: { id: string; fileHash: string } }
    expect(corrected.status).toBe(201)
    const confirmed = await callRoute(
      routes.M7,
      f.request(`/api/billing/imports/${replacement.import.id}/confirm`, 'POST', {
        fileHash: replacement.import.fileHash,
        replace: true,
        expectedCurrentImportIds: summary.importIds,
      }),
      { importId: replacement.import.id },
    )
    expect(confirmed.status).toBe(200)
    expect((await download('json', fingerprint)).response.status).toBe(409)
    const refreshed = await m12(query)
    const refreshedFingerprint = (refreshed.body as { dataFingerprint: string }).dataFingerprint
    expect(refreshedFingerprint).not.toBe(fingerprint)
    expect((await download('json', refreshedFingerprint)).response.status).toBe(200)
  })

  it('알 수 없는 본문 필드는 400, 잘못된 값은 422이고, 예산 승인자는 실적을 읽지만 매핑을 관리하지 못하며, 편집자는 실적을 읽지 못한다', async () => {
    // Act
    const unknownField = await m10({ expectedMappingVersion: 0, extra: true })
    const missingQuery = await m12('costKind=reported_cost')
    const badPeriods = await m11({
      baselineId: baseline.id,
      periods: [],
      costScope: { components: ['charge'], coverage: 'full' },
      conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    })
    await f.role('approver')
    const approverMappings = await m9()
    const approverPeriods = await m11({
      baselineId: baseline.id,
      periods: periods(),
      costScope: { components: ['charge'], coverage: 'partial' },
      conversionPolicy: { budgetAmounts: 'calculation', rate: null },
    })
    await f.role('editor')
    const editorActuals = await m12(
      `baselineId=${baseline.id}&periodMappingId=${(approverPeriods.body as { id: string }).id}&costKind=reported_cost`,
    )

    // Assert
    expect(unknownField.status).toBe(400)
    expect(missingQuery.status).toBe(422)
    expect(badPeriods.status).toBe(422)
    expect(approverMappings.status).toBe(403)
    expect(approverPeriods.status).toBe(201)
    expect(editorActuals.status).toBe(403)
  })
})
