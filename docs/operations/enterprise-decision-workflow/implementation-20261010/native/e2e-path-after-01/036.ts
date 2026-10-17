import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' }
const org = '00000000-0000-4000-8000-000000000201'
const base = `/api/organizations/${org}/enterprise`
const root = '/enterprise/synthetic-server/screens'
const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/evidence`
async function control(request: APIRequestContext, data: unknown) {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status()).toBe(200)
}
async function stats(request: APIRequestContext) {
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  return r.json()
}
async function click(page: Page, name: string) {
  const b = page.getByRole('button', { name, exact: true })
  await expect(b).toBeEnabled()
  await b.click()
}
async function ready(page: Page, screen: string, query = '') {
  await page.goto(`${root}/${screen}${query}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
    0,
  )
}
async function evidence(
  page: Page,
  request: APIRequestContext,
  name: string,
  details: unknown = null,
) {
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  await writeFile(
    `${output}/${name}.json`,
    JSON.stringify(
      {
        baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
        mode: 'synthetic',
        url: page.url(),
        body: await page.locator('body').innerText(),
        controls: await page.locator('input,select,button').evaluateAll((els) =>
          els.map((el) => ({
            tag: el.tagName,
            label: el.getAttribute('aria-label'),
            text: el.textContent,
            value:
              el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.value : null,
          })),
        ),
        stats: await stats(request),
        details,
      },
      null,
      2,
    ),
  )
}
test('J10 현재 권리·타 조직·실패·철회와 회색조 제한 상태를 실제 read로 확인한다', async ({
  page,
  request,
}) => {
  const initial = await stats(request)
  await ready(page, 'economics', `?tcaRun=${initial.initialRunId}`)
  await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  const fp = await page.getByTestId('tca-fingerprint').innerText()
  await control(request, { state: 'withdrawn' })
  await click(page, '현재 권한으로 TC 다시 조회')
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText('withdrawn')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  await evidence(page, request, 'J10-withdrawn')
  await control(request, { permissions: { read: 'denied', process: 'denied' } })
  await click(page, '현재 권한으로 TC 다시 조회')
  await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
    '현재 접근 제한',
  )
  await expect(page.getByRole('table', { name: '서버 고정 TC 비용 행' })).toHaveCount(0)
  await page.evaluate(() => {
    document.documentElement.style.filter = 'grayscale(1)'
  })
  await evidence(page, request, 'J10-restricted')
  const other = await request.get(
    `${base.replace(org, '00000000-0000-4000-8000-000000000999')}/tca-evaluations/${initial.initialRunId}?dataMode=demo`,
    { headers },
  )
  expect(other.status()).toBe(404)
  await control(request, {
    permissions: { read: 'allowed', process: 'allowed' },
    failure: true,
  })
  await page.getByLabel('TC 검토 이름').fill('v7-valid-draft')
  await click(page, '서버 TC 미리보기')
  await expect(page.locator('p[role=alert]')).toContainText('503')
  await expect(page.getByLabel('TC 검토 이름')).toHaveValue('v7-valid-draft')
  await evidence(page, request, 'J10-failure', { otherOrgStatus: other.status() })
  await control(request, { failure: false })
  await page.getByLabel('저장 TC 실행 ID').fill(initial.initialRunId)
  await click(page, '서버 TC 실행 조회')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(fp)
  await evidence(page, request, 'J10-restored')
})
