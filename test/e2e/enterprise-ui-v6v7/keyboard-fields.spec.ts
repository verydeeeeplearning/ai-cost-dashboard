import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { MAX_DECIMAL_TEXT_LENGTH } from '@/application/enterprise/ui-number-input'
import { laborUnknown } from './repair-flows'
const headers = { Authorization: 'Bearer synthetic-session' }
test('소유 키보드·오류 복원: Goodput 음수/자릿수·작은 양수/빈 값, 상세 보기 Arrow/Home/End·재방문', async ({
  page,
  request,
}) => {
  await page.goto('/enterprise/synthetic-server/screens/economics')
  await laborUnknown(page)
  const input = page.getByLabel('예상 유효 결과', { exact: true }),
    before = await (await request.get('/__ui-fixture/stats', { headers })).json()
  await input.fill('0.001')
  for (const invalid of ['-1', 'not-a-number', '9'.repeat(MAX_DECIMAL_TEXT_LENGTH + 1)]) {
    await input.fill(invalid)
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeDisabled()
    await input.press('Tab')
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('0.001')
    await expect(page.getByText('마지막 유효 입력을 복원했습니다.', { exact: false })).toBeVisible()
  }
  const after = await (await request.get('/__ui-fixture/stats', { headers })).json()
  expect(after.counts).toEqual(before.counts)
  await input.fill('')
  await input.press('Tab')
  await expect(input).toHaveValue('')
  await expect(input).toHaveAttribute('aria-invalid', 'false')
  await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('OUTCOME_NOT_MEASURED')
  await page.goto('/enterprise/synthetic-server')
  const nav = page.getByRole('tablist', { name: '서버 검토', exact: true }),
    tc = nav.getByRole('tab', { name: 'TC 고정', exact: true }),
    actual = nav.getByRole('tab', { name: '실적·경제성', exact: true })
  await tc.focus()
  await tc.press('ArrowRight')
  await expect(actual).toBeFocused()
  await expect(actual).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => new URL(page.url()).searchParams.get('reviewView')).toBe('실적·경제성')
  await actual.press('Home')
  await expect(tc).toBeFocused()
  await expect(tc).toHaveAttribute('aria-selected', 'true')
  await tc.press('End')
  await expect(actual).toBeFocused()
  await actual.press('ArrowRight')
  await expect(tc).toBeFocused()
  await tc.press('ArrowLeft')
  await expect(actual).toBeFocused()
  await page.reload()
  await expect(actual).toHaveAttribute('aria-selected', 'true')
  const out = `${enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final')}/keyboard-fields`
  await mkdir(out, { recursive: true })
  await page.screenshot({ path: `${out}/review-view.png`, fullPage: true })
  await writeFile(
    `${out}/proof.json`,
    JSON.stringify(
      {
        scope: 'synthetic actor / actual Next browser',
        invalidCases: ['negative', 'nondecimal', 'decimal text length'],
        lastValid: '0.001',
        blank: 'OUTCOME_NOT_MEASURED',
        countsBefore: before.counts,
        countsAfter: after.counts,
        keyboard: ['ArrowRight', 'ArrowLeft', 'Home', 'End'],
        revisit: new URL(page.url()).searchParams.get('reviewView'),
      },
      null,
      2,
    ),
  )
})
