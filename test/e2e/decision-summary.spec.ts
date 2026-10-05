import { openExample } from '../support/example-page'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const headline = (page: Page) =>
  page.getByRole('region', { name: '결론', exact: true }).locator('h3')
/** 도구 줄의 계산 기준 안내다. 추천 조합 기준이면 현재 선택 조합의 누적 비용과 차이를 표시한다. */
const basisNotice = (page: Page) => page.getByTestId('summary-basis')
/** 표시 기준 분할 버튼이다. 시나리오를 바꾸지 않고 요약 화면의 계산 기준만 바꾼다. */
const basisToggle = (page: Page) => page.getByRole('group', { name: '표시 기준' })
/** 문맥 막대에 표시한 현재 시나리오의 계산 실행 ID다. */
const runId = (page: Page) =>
  page.getByRole('banner', { name: '시나리오 정보' }).getByText(/^run-[0-9a-f]{16}$/)

async function openSummary(page: Page, path = '/') {
  await openExample(page, path)
  await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()
}

test.describe('의사결정 요약 화면', () => {
  test('탭 없이 추천 조합 기준의 결론과 필요 예산을 표시하고, 선택 조합 기준으로 전환할 수 있으며, 추천 조합을 적용하면 선택 조합 기준 결론으로 바뀌고 조합 화면의 리서치 선택이 바뀐다', async ({
    page,
  }) => {
    await openSummary(page)
    await expect(page.getByRole('tablist')).toHaveCount(0)
    await expect(headline(page)).toContainText(
      '추천 조합의 1년차~3년차 누적 예상 비용은 $1.53M이며, Closed API 전면 사용보다',
    )
    await expect(basisNotice(page)).toContainText(
      '보고서·승인 기준인 현재 선택 조합은 $1.74M로 $217K 높다',
    )
    const recommended = page.getByRole('region', { name: '추천 조합' })
    await expect(recommended).toContainText('선택 조합보다 $217K 절감')
    await expect(recommended.getByRole('list', { name: '바뀌는 업무' })).toHaveText(
      '리서치·의사결정: NeoCloud GPU · A100 → Open API · Balanced',
    )
    const budget = page.getByRole('region', { name: '핵심 지표' }).getByRole('group', {
      name: '필요 예산',
    })
    await expect(budget).toContainText('$1.53M')

    await basisToggle(page).getByRole('button', { name: '선택 조합', exact: true }).click()

    await expect(budget).toContainText('$1.74M')
    await expect(headline(page)).toContainText(
      '업무별로 선택한 배포 방식 조합의 1년차~3년차 누적 예상 비용은 $1.74M이며',
    )
    await basisToggle(page).getByRole('button', { name: '추천 조합', exact: true }).click()
    await expect(budget).toContainText('$1.53M')

    await recommended.getByRole('button', { name: '추천 조합으로 바꾸기' }).click()

    await expect(headline(page)).toContainText(
      '업무별로 선택한 배포 방식 조합의 1년차~3년차 누적 예상 비용은 $1.53M이며',
    )
    await expect(budget).toContainText('$1.53M')
    await expect(basisNotice(page)).toBeEmpty()
    await expect(recommended).toContainText('현재 선택 조합이 조건을 충족하는 최저 비용 조합이다.')
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '비용·개선' })
      .click()
    await expect(
      page.getByRole('button', { name: /^리서치·의사결정 · Open API · Balanced:/ }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  test('절감 기회 행의 적용 버튼을 키보드로 실행하면, 해당 업무의 선택이 바뀐다', async ({
    page,
  }) => {
    await openSummary(page)
    const opportunities = page.getByRole('list', { name: '절감 기회' })
    await expect(opportunities.getByText('추천 조합 전체 적용')).toHaveCount(0)
    const apply = opportunities.getByRole('button', {
      name: '적용: 리서치·의사결정 Open API · Balanced로 변경',
    })

    await apply.focus()
    await expect(apply).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(
      page.getByRole('region', { name: '핵심 지표' }).getByRole('group', { name: '필요 예산' }),
    ).toContainText('$1.53M')
  })

  for (const questionType of ['budget', 'deployment_mix', 'savings']) {
    test(`결정 질문 값(${questionType})이 있는 이전 공유 링크를 오류 없이 연다`, async ({
      page,
    }) => {
      await openSummary(page)
      await page.getByRole('button', { name: '공유 링크 만들기' }).click()
      const link = new URL(await page.getByRole('textbox', { name: '공유 링크' }).inputValue())
      const state: unknown = JSON.parse(
        Buffer.from(link.searchParams.get('s') ?? '', 'base64url').toString('utf8'),
      )
      link.searchParams.set(
        's',
        Buffer.from(JSON.stringify({ ...(state as object), questionType }), 'utf8').toString(
          'base64url',
        ),
      )

      await openSummary(page, `${link.pathname}${link.search}`)

      await expect(page.getByRole('tablist')).toHaveCount(0)
      await expect(headline(page)).toContainText('누적 예상 비용은 $1.53M')
      await expect(basisNotice(page)).toContainText('현재 선택 조합은 $1.74M')
    })
  }

  test('발표 보기는 근거 영역을 숨기고 같은 계산 실행 ID를 유지한다', async ({ page }) => {
    await openSummary(page)
    const record = await runId(page).textContent()

    await page.getByRole('button', { name: '발표 보기' }).click()

    await expect(page.getByRole('list', { name: '추천 조합의 비교 조건' })).toBeHidden()
    await expect(runId(page)).toHaveText(record ?? '')
  })

  test('공유 링크를 새 페이지에서 열면 시나리오와 화면 상태를 복원한다', async ({
    page,
    context,
  }) => {
    await openExample(page, '/mix')
    await page.getByRole('button', { name: /^리서치·의사결정 · Open API · Balanced:/ }).click()
    await expect(
      page.getByRole('button', { name: /^리서치·의사결정 · Open API · Balanced:/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    await page
      .getByRole('navigation', { name: '화면' })
      .getByRole('link', { name: '검토 홈' })
      .click()
    await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()
    await page.getByRole('button', { name: '발표 보기' }).click()
    const record = await runId(page).textContent()

    await page.getByRole('button', { name: '공유 링크 만들기' }).click()
    const link = await page.getByRole('textbox', { name: '공유 링크' }).inputValue()
    const shared = await context.newPage()
    await shared.goto(link)
    await expect(shared.getByRole('region', { name: '발표 요약' })).toBeVisible()

    await expect(shared.getByRole('button', { name: '발표 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(runId(shared)).toHaveText(record ?? '')
  })

  test('CSV 파일은 필수 열과 화면에 표시한 계산 실행 ID를 포함한다', async ({ page }) => {
    await openSummary(page)
    const record = await runId(page).textContent()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'CSV 내보내기' }).click(),
    ])

    expect(download.suggestedFilename()).toBe(`ai-cost-${record}.csv`)
    const content = await readFile(await download.path(), 'utf8')
    const [header, firstRow] = content.replace(/^﻿/, '').split('\r\n')
    expect(header).toBe('업무,배포 방식,기간,상태,금액,통화,사유,기준정보 버전,계산 실행 ID')
    expect(firstRow).toContain('2026-06-workbook')
  })

  test('손상된 공유 링크는 기본값으로 대체하지 않고 사유를 알린다', async ({ page }) => {
    await openExample(page, '/?s=broken$$')

    // Next.js의 경로 안내 요소도 alert 역할이므로 본문에서 찾는다.
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      '공유 링크의 시나리오를 해석할 수 없다',
    )
    await page.getByRole('button', { name: '기본 시나리오로 시작' }).click()
    await expect(page.getByRole('region', { name: '추천 조합' })).toBeVisible()
  })

  test('기준안 대비 금액의 근거 보기에서 두 조합의 누적 산식과 기간별 대안 금액을 확인한다', async ({
    page,
  }) => {
    await openSummary(page)

    await page.getByRole('button', { name: '기준안 대비 차이 근거 보기' }).click()

    const difference = page.getByRole('dialog', { name: '기준안 대비 차이 근거' })
    await expect(difference).toContainText('차이 = 추천 조합 누적 금액 − 기준안 누적 금액')
    await expect(difference).toContainText('추천 조합 1년차~3년차 누적')
    await expect(difference).toContainText('기준안 1년차~3년차 누적')
    await page.keyboard.press('Escape')

    // 자체 운영(GPU) 근거는 현재 선택 조합에 있으므로 선택 조합 기준으로 전환해 확인한다.
    await basisToggle(page).getByRole('button', { name: '선택 조합', exact: true }).click()
    await page.getByRole('button', { name: '선택 조합 합계 근거 보기' }).click()

    const selected = page.getByRole('dialog', { name: '선택 조합 합계 근거' })
    await expect(selected).toContainText('3년차 · NeoCloud GPU · A100')
    await expect(selected).toContainText('필요 GPU 수')
  })

  test('원화로 표시하면 결론을 원화로 표시하고, 근거 보기의 마지막 단계에 적용 환율, 기준일, 원본 주소를 표시한다', async ({
    page,
  }) => {
    await openSummary(page)
    const bar = page.getByRole('banner', { name: '시나리오 정보' })
    await bar.getByRole('combobox', { name: '표시 통화' }).selectOption('KRW')

    await expect(headline(page)).toContainText('누적 예상 비용은 ₩20.7억이며')
    await page.getByRole('button', { name: '직원 1인당 월 비용 근거 보기' }).click()
    const step = page.getByRole('dialog').getByRole('region', { name: '표시 통화 환산' })
    await expect(step).toContainText('1,355.05원/달러')
    await expect(step).toContainText('기준정보 환율 기준일: 2026-09-25')
    await expect(step).toContainText(
      'https://api.frankfurter.dev/v1/2026-09-25?base=USD&symbols=KRW',
    )
    await page.keyboard.press('Escape')

    const rate = bar.getByRole('textbox', { name: '환율 (KRW/USD)' })
    await rate.fill('1,400')
    await rate.press('Enter')
    await expect(headline(page)).toContainText('누적 예상 비용은 ₩21.4억이며')
    await expect(rate).toBeFocused()
    await expect(rate).toHaveValue('1400')
  })
})
