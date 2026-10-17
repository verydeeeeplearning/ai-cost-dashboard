import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { click, laborUnknown } from './repair-flows'
import * as currentUi from './current-ui-flows'
const root = '/enterprise/synthetic-server/screens',
  headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
const output = () => `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/shell-context`
test('shell 모바일 320/390·Escape·항목 재선택·키보드 초점·다른 경로와 뒤로가기', async ({
  page,
}) => {
  const proof = []
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${root}/overview`)
    const opener = page.getByRole('button', { name: '전사 메뉴', exact: true }),
      nav = page.locator('#enterprise-navigation')
    await expect(nav).toBeHidden()
    await opener.focus()
    await opener.press('Enter')
    await expect(nav).toBeVisible()
    await opener.press('Tab')
    await page.keyboard.press('Escape')
    await expect(nav).toBeHidden()
    await expect(opener).toBeFocused()
    await opener.press('Enter')
    await page.getByRole('link', { name: '결정 현황', exact: true }).click()
    await expect(nav).toBeHidden()
    await expect(opener).toBeFocused()
    await opener.press('Enter')
    await page.getByRole('link', { name: '대안·비용', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('대안 비교')
    await expect(nav).toBeHidden()
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('업무·검토 요약')
    await expect(nav).toBeHidden()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflow).toBe(false)
    proof.push({
      width,
      closedMenuHidden: true,
      escapeFocusReturned: true,
      currentReselectFocusReturned: true,
      backClosed: true,
      overflow,
    })
  }
  await mkdir(output(), { recursive: true })
  await writeFile(`${output()}/mobile.json`, JSON.stringify(proof, null, 2))
})
test('TC header 기준 전환: 취소 무쓰기·새 경계·서버 미리보기/고정/CSV·과거 불변·재방문', async ({
  page,
  request,
}) => {
  await page.goto(`${root}/economics`)
  await laborUnknown(page)
  await click(page, '서버 TC 고정 저장')
  await currentUi.confirmAndReadFixedTca(page, request)
  await expect(currentUi.fixedTcaReference(page)).toBeVisible()
  const ledgerId = await page.evaluate(
    () =>
      new URL(location.href).searchParams.get('editableLedger') ??
      sessionStorage.getItem('enterprise-server-ref:editableLedger'),
  )
  expect(ledgerId).toMatch(/^[a-f0-9-]{36}$/)
  const readLedger = async () => {
    const response = await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
    expect(response.status(), await response.text()).toBe(200)
    const value = await response.json()
    expect(value.ledgerId).toBe(ledgerId)
    return value
  }
  const oldRun = new URL(page.url()).searchParams.get('tcaRun')!,
    oldView = await (
      await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
    ).json(),
    oldLedger = await readLedger(),
    before = await (await request.get('/__ui-fixture/stats', { headers })).json(),
    basis = page.getByLabel('금액 기준', { exact: true })
  await expect(basis).toHaveValue('period_cost')
  await basis.selectOption('nominal_cash')
  await page.keyboard.press('Escape')
  await expect(basis).toBeFocused()
  await expect(basis).toHaveValue('period_cost')
  expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
    before.counts,
  )
  await basis.selectOption('nominal_cash')
  await click(page, '금액 기준 새 경계 저장')
  await expect(basis).toHaveValue('nominal_cash')
  await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  await click(page, '서버 TC 미리보기')
  const preview = page.getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })
  await expect(preview).toContainText('nominal_cash')
  await expect(preview.getByTestId('tc-preview-total')).toContainText('미산정')
  await click(page, '서버 TC 고정 저장')
  await currentUi.confirmAndReadFixedTca(page, request)
  await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeEnabled()
  const newRun = new URL(page.url()).searchParams.get('tcaRun')!
  expect(newRun).not.toBe(oldRun)
  const newView = await (
      await request.get(`${base}/tca-evaluations/${newRun}?dataMode=demo`, { headers })
    ).json(),
    newLedger = await readLedger()
  expect(newView.document.result.recognitionBasis).toBe('nominal_cash')
  expect(newView.document.scenario.tca.boundaryRevisionId).toBe(newLedger.boundary.id)
  expect(newLedger.boundary.id).not.toBe(oldLedger.boundary.id)
  expect(newView.fingerprint).not.toBe(oldView.fingerprint)
  await click(page, '서버 전체 CSV 받기')
  await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText(newView.fingerprint)
  const csv = await page.getByLabel('서버 CSV 본문', { exact: true }).inputValue()
  expect(
    await (
      await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
    ).json(),
  ).toEqual(oldView)
  await page.reload()
  await expect(basis).toHaveValue('nominal_cash')
  await currentUi.readFixedTca(page, request, newRun)
  await expect(currentUi.fixedTcaReference(page)).toContainText(newView.fingerprint)
  await mkdir(output(), { recursive: true })
  await writeFile(
    `${output()}/basis.json`,
    JSON.stringify(
      {
        oldRun,
        newRun,
        oldView,
        newView,
        oldLedger,
        newLedger,
        beforeCounts: before.counts,
        missingCashDate: 'unknown retained',
        csv,
        basisColumnPresent: csv.includes('recognitionBasis'),
        fixedResultAndCsvFingerprintSame: csv.includes(newView.fingerprint),
      },
      null,
      2,
    ),
  )
  await writeFile(`${output()}/cash-result.csv`, csv)
  // Full CSV must explicitly carry the server-fixed recognition basis. Keep RED until the common exporter adds it.
  expect(csv).toContain('nominal_cash')
})
test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  page,
  request,
}) => {
  const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
    proof = []
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1080 })
    await page.goto(`${root}/comparison`)
    await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
    await expect(page.getByRole('banner')).toContainText(b.operatingService.revision.name)
    await expect(page.getByRole('banner')).toContainText(
      b.decision.revision.baselineAlternativeRevisionId,
    )
    await expect(page.getByRole('banner')).toContainText(b.decision.revision.period.start)
    await expect(page.getByLabel('금액 기준', { exact: true })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflow).toBe(false)
    await mkdir(output(), { recursive: true })
    await page.screenshot({ path: `${output()}/context-${width}.png`, fullPage: true })
    proof.push({ width, overflow, header: await page.getByRole('banner').innerText() })
  }
  await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  await expect
    .poll(() => new URL(page.url()).searchParams.get('organizationId'))
    .toBe(b.scenario.tca.organizationId)
  expect(new URL(page.url()).searchParams.get('baselineAlternativeRevisionId')).toBe(
    b.decision.revision.baselineAlternativeRevisionId,
  )
  await page.reload()
  await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  await writeFile(`${output()}/context.json`, JSON.stringify(proof, null, 2))
})
