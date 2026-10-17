import * as currentUi from './current-ui-flows'
import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { randomUUID, createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' },
  org = '00000000-0000-4000-8000-000000000201',
  base = `/api/organizations/${org}/enterprise`
test('기존 mapping GET: 고정 참조 적용·무쓰기·재방문·current read 회수 시 상세 숨김', async ({
  page,
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    source = await (await request.get('/__ui-fixture/legacy-seed')).json()
  const initial = await (
    await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
  ).json()
  const approved = await request.post(`/api/projects/${b.projectId}/budget-baselines`, {
    headers: { ...headers, Origin: enterpriseUiOrigin(3192), 'Idempotency-Key': randomUUID() },
    data: {
      runId: source.sourceRunId,
      reason: '합성 mapping read fixture의 독립 원래 계획 기준선',
      expectedCurrentBaselineId: initial.current?.id ?? null,
    },
  })
  expect(approved.status(), await approved.text()).toBe(201)
  const baseline = (await approved.json()).baseline,
    fields = {
      baselineId: baseline.id,
      projectId: b.projectId,
      sourceSnapshotHash: createHash('sha256')
        .update(canonicalJson(baseline.snapshot))
        .digest('hex'),
      selectedPeriodIds: [baseline.snapshot.periods[0].periodId],
      period: b.decision.revision.period,
      budgetBasis: 'period_cost',
      interpretation: '합성 원래 선택 기간의 명시적 검토 해석 · 승인/예약/link 없음',
      evidence: [
        {
          scope: 'public',
          dataType: 'user_assumption',
          revisionId: 'mapping-policy-synthetic-v1',
          applicabilityRevisionId: 'selected-periods-review-v1',
        },
      ],
    }
  const saved = await request.post(`${base}/baseline-mappings`, {
    headers: { ...headers, Origin: enterpriseUiOrigin(3192), 'Idempotency-Key': randomUUID() },
    data: { dataMode: 'demo', fields },
  })
  expect(saved.status(), await saved.text()).toBe(201)
  const mapping = (await saved.json()).revision,
    url = `${base}/baseline-mapping-revisions/${mapping.id}?dataMode=demo`,
    read = await request.get(url, { headers })
  expect(read.status()).toBe(200)
  expect(read.headers()['cache-control']).toContain('no-store')
  expect(await read.json()).toEqual(mapping)
  await page.goto('/enterprise/synthetic-server/screens/portfolio')
  await currentUi.completePortfolioChoices(page, request)
  await page.getByRole('button', { name: '서버 조합 개정 저장', exact: true }).click()
  await expect(page.getByTestId('investment-revision')).toBeVisible()
  await page.getByLabel('기간·비용 기준 매핑 고정 개정', { exact: true }).fill(mapping.id)
  const before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  const panel = page.getByRole('region', { name: '고정 예산 기간·비용 매핑', exact: true })
  await expect(panel).toContainText(mapping.sourceSnapshotHash)
  await expect(panel).toContainText(mapping.interpretation)
  await page
    .getByRole('button', { name: '조회한 매핑의 고정 기준선 참조 사용', exact: true })
    .click()
  await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  await expect(page.getByLabel('예산 프로젝트 ID', { exact: true })).toHaveValue(mapping.projectId)
  await expect(
    page.getByRole('button', { name: '예산 기준선 독립 연결', exact: true }),
  ).toBeDisabled()
  expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
    before.counts,
  )
  await page.reload()
  await expect(panel).toContainText(mapping.id)
  await expect(page.getByLabel('예산 기준선 ID', { exact: true })).toHaveValue(mapping.baselineId)
  const restored = await panel.innerText(),
    afterRevisit = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(afterRevisit.counts).toEqual(before.counts)
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/baseline-mapping`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(panel).toContainText(mapping.id)
  await page.screenshot({ path: `${out}/mobile.png`, fullPage: true })
  const denied = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'removed' },
  })
  expect(denied.status()).toBe(200)
  await page.getByRole('button', { name: '현재 권한으로 기간·비용 매핑 조회', exact: true }).click()
  await expect(panel).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toContain(mapping.sourceSnapshotHash)
  expect((await request.get(url, { headers })).status()).toBe(404)
  const restore = await request.post('/__ui-fixture/control', {
    headers,
    data: { memberStatus: 'active' },
  })
  expect(restore.status()).toBe(200)
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope:
          'synthetic actor; existing production mappingCreate/read plus actual Next UI; no new endpoint, no enterprise approval/link',
        mapping,
        restored,
        countsBeforeRead: before.counts,
        countsAfterRevisit: afterRevisit.counts,
        mobileViewport: { width: 390, height: 844 },
        readNoWrite: true,
        linked: false,
        accessRemovedDetailsHidden: true,
      },
      null,
      2,
    ),
  )
})
