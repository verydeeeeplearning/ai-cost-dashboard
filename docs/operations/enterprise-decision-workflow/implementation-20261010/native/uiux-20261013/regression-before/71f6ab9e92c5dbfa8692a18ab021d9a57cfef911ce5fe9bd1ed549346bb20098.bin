import {
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
} from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' }
test('독립 원래 계획 예산: 취소·중복 클릭·실제 CAS/read·재방문·Enterprise 승인 별도', async ({
  page,
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    source = await (await request.get('/__ui-fixture/legacy-seed')).json()
  await page.goto('/enterprise/synthetic-server/screens/portfolio')
  const panel = page.getByRole('region', { name: '독립 프로젝트 예산 기준선', exact: true })
  await expect(panel.getByRole('table')).toBeVisible()
  await page.getByLabel('예산 승인 원래 계산 run ID', { exact: true }).fill(source.sourceRunId)
  await page.getByLabel('예산 승인 이유', { exact: true }).fill('독립 합성 원래 계획 예산 검토')
  const before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(
    panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }),
  ).toBeFocused()
  expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
    before.counts,
  )
  await panel.getByRole('button', { name: '독립 예산 승인 확인', exact: true }).click()
  await page
    .getByRole('button', { name: '합성 예산 승인 저장', exact: true })
    .evaluate((el: HTMLButtonElement) => {
      el.click()
      el.click()
    })
  await expect(page.getByTestId('project-budget-baseline')).toBeVisible()
  const list = await (
      await request.get(`/api/projects/${b.projectId}/budget-baselines`, { headers })
    ).json(),
    after = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(after.counts.baselines).toBe(before.counts.baselines + 1)
  expect(list.current.run.id).toBe(source.sourceRunId)
  expect(list.current.status).toBe('approved')
  expect(list.current.approvalReason).toBe('독립 합성 원래 계획 예산 검토')
  expect(await page.getByTestId('investment-authorization').count()).toBe(0)
  const failed = await request.post(`/api/projects/${b.projectId}/budget-baselines`, {
    headers: {
      ...headers,
      Origin: enterpriseUiOrigin(3192),
      'Idempotency-Key': 'shell-budget-stale',
    },
    data: {
      runId: source.sourceRunId,
      reason: '오래된 기준선으로 승인',
      expectedCurrentBaselineId: null,
    },
  })
  expect(failed.status()).toBe(409)
  await page.reload()
  await expect(page.getByTestId('project-budget-baseline')).toContainText(list.current.id)
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/project-budget`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/budget-revisit.png`, fullPage: true })
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope:
          'synthetic actor; production legacy BudgetBaseline F1/F2; not enterprise full_tca approval',
        before: before.counts,
        after: after.counts,
        list,
        staleStatus: failed.status(),
        cancelNoWrite: true,
        doubleClickOneWrite: true,
      },
      null,
      2,
    ),
  )
})
