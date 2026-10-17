import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' },
  base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
test('UX09 actual TCP producer: empty·explicit mapping·preview cancel·single adoption·separate TC freeze·revisit preserve original', async ({
  page,
  request,
}) => {
  const seed = await (await request.get('/__ui-fixture/legacy-seed')).json(),
    before = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  await page.goto('/enterprise/synthetic-server/screens/economics')
  const panel = page.getByRole('region', { name: '공급 후보 고정 계획 원장 채택' })
  await expect(panel.getByRole('button', { name: '새 계획 원장 채택', exact: true })).toBeDisabled()
  await expect(
    panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }),
  ).toBeDisabled()
  await panel.getByLabel('채택 원천 run ID').fill(seed.sourceRunId)
  await panel.getByLabel('채택 원장 경계 ID').fill(seed.boundaryRevisionId)
  await panel.getByLabel('명시적 기간 연결 JSON').fill(JSON.stringify(seed.periods))
  await panel.getByLabel('채택 기간 ID · 쉼표 구분').fill(seed.periodIds.join(','))
  await panel.getByRole('button', { name: '고정 원천 채택 미리보기', exact: true }).click()
  await expect(panel.getByTestId('legacy-adoption-preview')).toBeVisible()
  expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
    before,
  )
  await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  await page.getByRole('button', { name: '채택 확인 취소', exact: true }).click()
  expect(await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()).toEqual(
    before,
  )
  await panel.getByRole('button', { name: '새 계획 원장 채택', exact: true }).click()
  await page
    .getByRole('button', { name: '채택 확인 실행', exact: true })
    .evaluate((b: HTMLButtonElement) => {
      b.click()
      b.click()
      b.click()
    })
  await expect(panel.getByTestId('legacy-adoption-saved')).toBeVisible()
  const after = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  expect(after.counts.proofs).toBe(before.counts.proofs + 1)
  expect(after.counts.ledgers).toBe(before.counts.ledgers + 1)
  expect(after.counts.audit).toBe(before.counts.audit + 1)
  expect(after.counts.tca).toBe(before.counts.tca)
  expect(after.original).toEqual(before.original)
  const projection = new URL(page.url()).searchParams.get('legacyProjection')!
  const proofResponse = await request.get(
    `${base}/legacy-plan-projections/${projection}?dataMode=demo`,
    { headers },
  )
  expect(proofResponse.status()).toBe(200)
  expect(proofResponse.headers()['cache-control']).toContain('no-store')
  const proof = await proofResponse.json()
  expect(proof.sourceRunId).toBe(seed.sourceRunId)
  expect(proof.syntheticDependency).toBe(true)
  await panel.getByRole('button', { name: '채택 원장 TC 미리보기', exact: true }).click()
  await expect(
    panel.getByLabel('채택 원장 TC 미리보기').getByTestId('tc-preview-total'),
  ).toBeVisible()
  await panel.getByRole('button', { name: '채택 원장 새 TC 고정', exact: true }).click()
  await page
    .getByRole('button', { name: '채택 확인 실행', exact: true })
    .evaluate((b: HTMLButtonElement) => {
      b.click()
      b.click()
    })
  await expect(panel.getByTestId('legacy-adoption-fixed')).toBeVisible()
  const frozen = await (await request.get('/__ui-fixture/legacy-stats', { headers })).json()
  expect(frozen.counts.tca).toBe(after.counts.tca + 1)
  expect(frozen.counts.proofs).toBe(after.counts.proofs)
  expect(frozen.original).toEqual(before.original)
  const run = new URL(page.url()).searchParams.get('legacyTcaRun')!,
    old = await (
      await request.get(`${base}/tca-evaluations/${run}?dataMode=demo`, { headers })
    ).json()
  const ledgerId = new URL(page.url()).searchParams.get('legacyLedger')!,
    ledgerRead = await request.get(
      `${base}/tca-ledgers/${ledgerId}?dataMode=demo&revisionId=${old.document.scenario.tca.ledgerRevisionId}`,
      { headers },
    )
  expect(ledgerRead.status()).toBe(200)
  const ledger = await ledgerRead.json(),
    sourceLines = ledger.revision.lines.filter(
      (line: { sourceProjection?: unknown }) => line.sourceProjection,
    ),
    fixedPanel = panel.getByTestId('legacy-adoption-fixed'),
    detailButton = fixedPanel.getByRole('button', { name: '총비용 근거 상세', exact: true }),
    drawer = page.getByRole('dialog', { name: '고정 비용 근거 상세' })
  expect(sourceLines.length).toBeGreaterThan(0)
  await detailButton.click()
  await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  for (const line of sourceLines)
    await expect(drawer).toContainText(`원천 행 ${line.sourceProjection.rowKey}`)
  await page.keyboard.press('Escape')
  await expect(detailButton).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.reload()
  await expect(panel.getByTestId('legacy-adoption-proof')).toContainText(projection)
  await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  await detailButton.click()
  await expect(drawer).toContainText(`원장 ID ${ledgerId}`)
  await expect(drawer).toContainText(`고정 원천 증명 ${projection}`)
  await page.keyboard.press('Escape')
  await page.goto('/enterprise/synthetic-server/screens/service')
  await page.goBack()
  await expect(panel.getByTestId('legacy-adoption-fixed')).toContainText(old.fingerprint)
  const read = await (
    await request.get(`${base}/legacy-plan-projections/${projection}?dataMode=demo`, { headers })
  ).json()
  expect(read).toEqual(proof)
  const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/source-adoption`
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/revisit-390.png`, fullPage: true })
  await writeFile(
    `${output}/proof.json`,
    JSON.stringify(
      {
        scope:
          'synthetic actor / actual Next page + TCP production factory + PGlite; Next API composition wrapper UNRUN',
        seed,
        before,
        after,
        frozen,
        proof,
        run,
        fingerprint: old.fingerprint,
        ledgerId,
        sourceLineage: sourceLines.map((line: { id: string; sourceProjection: unknown }) => ({
          id: line.id,
          sourceProjection: line.sourceProjection,
        })),
        body: await panel.innerText(),
      },
      null,
      2,
    ),
  )
})
