import { openExample } from '../support/example-page'
import { enterpriseTestArtifactDirectory } from '../support/enterprise-test-storage'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

test('요약 재계산 실패의 현재 표시와 흐림 표시를 비교용으로 캡처한다', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openExample(page, '/')
  await expect(page.getByRole('region', { name: '결론', exact: true }).locator('h3')).toBeVisible()
  await page.evaluate(() => {
    const encode = TextEncoder.prototype.encode
    TextEncoder.prototype.encode = function (input) {
      if (input?.includes('"engineVersion"')) throw new Error('시험 계산 실패')
      return encode.call(this, input)
    }
  })
  await page.getByRole('button', { name: '예산 입력' }).click()
  const form = page.getByRole('form', { name: '예산 입력' })
  await form.getByLabel('누적 예산(USD)').fill('2000000')
  await form.getByRole('button', { name: '적용' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '이전 입력 기준' })).toBeVisible()
  const directory = enterpriseTestArtifactDirectory('main-summary-failure')
  await mkdir(directory, { recursive: true })
  await page.screenshot({ path: resolve(directory, 'summary-failure-current.png') })
  await page.addStyleTag({
    content: 'main [data-view-mode] > :not([role="alert"]) { opacity: .6 }',
  })
  await page.screenshot({ path: resolve(directory, 'summary-failure-dimmed.png') })
})

test('2560×1440에서 오류가 세로 스크롤 막대를 추가해도 입력 칸의 가로 위치가 유지된다 @scrollbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2560, height: 1440 })
  await openExample(page, '/mix')
  await page.addStyleTag({ content: '::-webkit-scrollbar { width: 17px; height: 17px; }' })
  const table = page.getByRole('table', { name: '업무 조건과 수요 가정' })
  await expect(table).toBeVisible()
  const positions = () =>
    table.evaluate((element) =>
      [...element.querySelectorAll('input')].map((input) => ({
        label: input.getAttribute('aria-label'),
        x: input.getBoundingClientRect().x,
      })),
    )
  const before = await positions()
  console.info(
    '오류 표시 전 문서 크기',
    await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      viewport: innerHeight,
      gutter: innerWidth - document.documentElement.clientWidth,
    })),
  )
  for (const row of ['생산성·운영', '데이터 분석', '리서치·의사결정', '에이전트 자동화'])
    for (const year of ['1년차', '2년차', '3년차'])
      await table.getByLabel(`${row} ${year} 참여율(%)`, { exact: true }).fill('120')
  await expect(table.getByText(/100% 사이로 입력한다$/)).toHaveCount(12)
  const after = await positions()
  console.info(
    '오류 표시 후 문서 크기',
    await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      viewport: innerHeight,
      gutter: innerWidth - document.documentElement.clientWidth,
    })),
  )
  expect(after).toHaveLength(before.length)
  const maximum = Math.max(
    ...after.map((position, index) => Math.abs(position.x - before[index]!.x)),
  )
  expect(maximum).toBeLessThanOrEqual(1)
  console.info(`스크롤 막대 추가 뒤 ${after.length}개 입력 칸의 최대 이동: ${maximum.toFixed(2)}px`)
})

test('스크롤 막대 공간을 확보한 공개 화면 6개를 해상도 5개에서 확인한다 @scrollbar', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const directory = enterpriseTestArtifactDirectory('main-public-layout')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of [
    [2560, 1440],
    [1920, 1080],
    [1536, 864],
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width: width!, height: height! })
    for (const [name, path] of [
      ['summary', '/'],
      ['mix', '/mix'],
      ['crossover', '/crossover'],
      ['experiments', '/experiments'],
      ['catalog', '/catalog'],
      ['report', '/report'],
    ]) {
      await openExample(page, path!)
      await page.addStyleTag({ content: '::-webkit-scrollbar { width: 17px; height: 17px; }' })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForFunction(
        () =>
          !document.querySelector('main [aria-busy="true"]') &&
          !/불러오는 중|계산하는 중|만드는 중/.test(
            document.querySelector('main')?.textContent ?? '',
          ),
      )
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.getBoundingClientRect().width,
        ),
      ).toBe(0)
      await page.screenshot({ path: resolve(directory, `${name}-${width}x${height}.png`) })
    }
  }
})
