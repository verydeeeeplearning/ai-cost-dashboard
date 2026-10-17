import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { click } from './repair-flows'
const output = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/repair')}/evidence`
test('운영 수요: 대기·거절·대체와 변경 한도의 실제 고정 개정, 운영 적용 구분', async ({
  page,
  request,
}) => {
  const headers = { Authorization: 'Bearer synthetic-session' }
  await page.goto('/enterprise/synthetic-server/screens/operations')
  await expect(
    page.getByRole('heading', { level: 2, name: '서버 운영 공수·수요·재투입' }),
  ).toBeVisible()
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  const cases = [
    {
      kind: 'queued',
      limit: '18000',
      served: '18000',
      queued: '2000',
      rejected: '0',
      alternative: '0',
    },
    {
      kind: 'rejected',
      limit: '15000',
      served: '15000',
      queued: '0',
      rejected: '5000',
      alternative: '0',
    },
    {
      kind: 'alternative',
      limit: '17000',
      served: '17000',
      queued: '0',
      rejected: '0',
      alternative: '3000',
    },
  ]
  const rows = []
  for (const value of cases) {
    await page.getByLabel('수요 한도', { exact: true }).fill(value.limit)
    await page.getByLabel('초과 처리 방식').selectOption(value.kind)
    if (value.kind === 'alternative')
      await page.getByLabel('대체 품질 영향').selectOption('unknown')
    const previous = (await page.getByTestId('demand-revision').count())
      ? await page.getByTestId('demand-revision').innerText()
      : ''
    await click(page, '수요 정책 개정 저장')
    await expect(page.getByTestId('demand-revision')).not.toHaveText(previous)
    for (const [label, key] of [
      ['처리', 'served'],
      ['대기', 'queued'],
      ['거절', 'rejected'],
      ['대체', 'alternative'],
    ] as const)
      await expect(page.getByTestId('demand-revision')).toContainText(`${label} ${value[key]}`)
    await expect(page.getByTestId('demand-revision')).toContainText('실제 한도 변경 전')
    if (value.kind === 'alternative')
      await expect(page.getByTestId('demand-revision')).toContainText('품질 unknown')
    rows.push({ input: value, actual: await page.getByTestId('demand-revision').innerText() })
  }
  await mkdir(output, { recursive: true })
  await page.screenshot({ path: `${output}/repair-demand-three-policies.png`, fullPage: true })
  const stats = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await writeFile(
    `${output}/repair-demand-three-policies.json`,
    JSON.stringify(
      {
        mode: 'synthetic / actual production HTTP+PGlite',
        rows,
        journal: stats.journal,
        executionApplication: 'unrun; actual operations not applied',
      },
      null,
      2,
    ),
  )
})
