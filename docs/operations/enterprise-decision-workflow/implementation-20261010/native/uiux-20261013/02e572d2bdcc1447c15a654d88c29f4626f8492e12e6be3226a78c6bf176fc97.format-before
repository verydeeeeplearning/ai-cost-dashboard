import { enterpriseUiArtifactPath } from '../../support/enterprise-ui-runtime-paths'
import { completePortfolioChoices } from '../enterprise-ui-v6v7/current-ui-flows'
import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const headers = { Authorization: 'Bearer synthetic-session' },
  root = '/enterprise/synthetic-server/screens/'
const names = {
  overview: '업무·검토 요약',
  comparison: '대안 비교',
  service: '업무 정의·요구 조건',
  economics: '비용·경제성',
  operations: '운영 공수·수요·재투입',
  resources: '공유 자원',
  contracts: '계약 조건',
  portfolio: '투자 조합',
  reviews: '고정 검토·선택',
  actuals: '실적 정정',
  product: '상품 조건',
}
async function evidence(page: Page, request: APIRequestContext, name: string) {
  await mkdir(enterpriseUiArtifactPath('output/enterprise-ui-final/evidence'), { recursive: true })
  await page.screenshot({
    path: enterpriseUiArtifactPath(`output/enterprise-ui-final/evidence/${name}.png`),
    fullPage: true,
  })
  const r = await request.get('/__ui-fixture/stats', { headers })
  expect(r.status()).toBe(200)
  await writeFile(
    enterpriseUiArtifactPath(`output/enterprise-ui-final/evidence/${name}.json`),
    JSON.stringify(await r.json(), null, 2),
  )
}
async function open(page: Page, id: keyof typeof names) {
  await page.goto(root + id)
  await expect(page.getByRole('heading', { name: names[id], exact: true, level: 1 })).toBeVisible()
  const menu = page.locator('summary').filter({ hasText: `${names[id]} · 화면 이동` })
  const navigation = page.getByRole('navigation', { name: '서버 11개 화면', exact: true })
  await menu.click()
  await expect(navigation).toBeVisible()
  await expect(navigation.getByRole('link')).toHaveCount(11)
  await menu.focus()
  await menu.press('Escape')
  await expect(navigation).not.toBeVisible()
  await expect(menu).toBeFocused()
}
const click = async (page: Page, name: string) => {
  const button = page.getByRole('button', { name, exact: true })
  await expect(button).toBeEnabled()
  await button.click()
}
const control = async (request: APIRequestContext, data: unknown) => {
  const r = await request.post('/__ui-fixture/control', { headers, data })
  expect(r.status()).toBe(200)
}
test('업무 정의·요구 조건·활성화·작업량 매핑의 실제 저장과 정정', async ({ page, request }) => {
  await open(page, 'overview')
  await expect(page.getByRole('table', { name: '실제 서버 업무 목록' })).toBeVisible()
  await evidence(page, request, 'S01-overview')
  await open(page, 'service')
  await expect(page.getByTestId('service-revision')).toBeVisible()
  const initialGeneration = Number(
    (await page.getByTestId('service-revision').innerText()).match(/세대 (\d+)/)![1],
  )
  await page.getByLabel('업무 이름', { exact: true }).fill('서버 브라우저 문의 업무')
  await click(page, '업무 개정 저장')
  await expect(page.getByTestId('service-revision')).toContainText(`세대 ${initialGeneration + 1}`)
  await click(page, '완료 정의 고정 저장')
  await expect(page.getByTestId('definition-revision')).toContainText('개정 1')
  await click(page, '요구 조건 고정 저장')
  const beforeActivation = await page.getByTestId('service-revision').innerText()
  await click(page, '고정 조건으로 업무 활성화')
  await click(page, '활성화 취소')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByTestId('service-revision')).toHaveText(beforeActivation)
  await click(page, '고정 조건으로 업무 활성화')
  await click(page, '활성화 저장 확인')
  await expect(page.getByTestId('service-revision')).toContainText('상태 active')
  const adopted = await page.getByTestId('service-revision').innerText()
  await page.getByLabel('완료 규칙', { exact: true }).fill('완료 검수와 중복 제거를 확인한 문의')
  await click(page, '완료 정의 고정 저장')
  await expect(page.getByTestId('definition-revision')).toContainText('개정 2')
  await expect(page.getByTestId('service-revision')).toHaveText(adopted)
  await click(page, '합성 작업량 고정 등록')
  await click(page, '분할 정책 개정 저장')
  await expect(page.getByTestId('split-revision')).toContainText('미배분 5000')
  await click(page, '고정 정책으로 업무 매핑 저장')
  await expect(page.getByTestId('binding-revision')).toContainText('업무 배분 15000')
  await page.getByLabel('업무 배분 비율').fill('0.5')
  await click(page, '분할 정책 개정 저장')
  await expect(page.getByTestId('split-revision')).toContainText('세대 2')
  await click(page, '고정 정책으로 업무 매핑 저장')
  await expect(page.getByTestId('binding-revision')).toContainText('미배분 10000')
  await page.reload()
  await expect(page.getByTestId('binding-revision')).toContainText('세대 2')
  await expect(page.getByLabel('업무 배분 비율')).toHaveValue('0.5')
  await evidence(page, request, 'S03-service-mapping')
})

test('운영 공수·수요·재투입의 실제 저장과 정정', async ({ page, request }) => {
  await open(page, 'operations')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('순공수 5200분')
  await page.getByLabel('수용 비율').fill('0.6')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('순공수 -4800분')
  await page.getByLabel('수용 비율').fill('0.7')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  await click(page, '고정 운영 개정 민감도 미리보기')
  await expect(page.getByRole('table', { name: '서버 운영 민감도' })).toBeVisible()
  await click(page, '수요 정책 개정 저장')
  await expect(page.getByTestId('demand-revision')).toContainText('대기 2000')
  await page.getByLabel('수요 한도').fill('19000')
  await click(page, '수요 정책 개정 저장')
  await expect(page.getByTestId('demand-revision')).toContainText('대기 1000')
  await click(page, '재투입 계획 저장')
  await click(page, '재투입 계획 사건 저장')
  await expect(page.getByRole('table', { name: '서버 재투입 사건' })).toContainText('planned')
  await page.reload()
  await expect(page.getByTestId('operating-revision')).toContainText('세대 3')
  await expect(page.getByLabel('수요 한도')).toHaveValue('19000')
  await evidence(page, request, 'S05-operations')
})

test('자원·대안·조합·TC·상품의 실제 고정 저장', async ({ page, request }) => {
  for (const [id, kind, label] of [['resources', '자원', '자원 이름']] as const) {
    await open(page, id)
    await page.getByLabel(label).fill(`브라우저 합성 ${kind}`)
    const button = page.getByRole('button', { name: `서버 ${kind} 개정 저장`, exact: true })
    await expect(button).toBeEnabled()
    await button.evaluate((node: HTMLElement) => {
      node.click()
      node.click()
    })
    await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
    await page.getByLabel(label).fill(`정정 합성 ${kind}`)
    await click(page, `서버 ${kind} 개정 저장`)
    await expect(page.getByTestId('investment-revision')).toContainText('세대 2')
    await page.reload()
    await expect(page.getByTestId('investment-revision')).toContainText(`정정 합성 ${kind}`)
    await evidence(page, request, id === 'resources' ? 'S06-resource' : 'S07-contract')
  }
  await open(page, 'comparison')
  await click(page, '서버 대안 평가 미리보기')
  await click(page, '서버 대안 평가 고정 저장')
  await click(page, '평가 고정 취소')
  await expect(page.getByTestId('decision-fingerprint')).toHaveCount(0)
  await click(page, '서버 대안 평가 고정 저장')
  await click(page, '대안 평가 고정 저장 확인')
  await expect(page.getByTestId('decision-fingerprint')).toBeVisible()
  await evidence(page, request, 'S02-comparison')
  await open(page, 'reviews')
  await expect(page.getByTestId('decision-fingerprint')).toBeVisible()
  await click(page, '고정 평가에 보류 기록 저장')
  await expect(page.getByTestId('decision-record')).toContainText('defer')
  await page.reload()
  await expect(page.getByTestId('decision-record')).toContainText('defer')
  await evidence(page, request, 'S09-review')
  await open(page, 'portfolio')
  await completePortfolioChoices(page, request)
  await click(page, '서버 조합 개정 저장')
  await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
  await click(page, '서버 조합 미리보기')
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 취소')
  await expect(page.getByTestId('portfolio-fingerprint')).toHaveCount(0)
  await click(page, '서버 조합 고정 저장')
  await click(page, '조합 고정 저장 확인')
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click(page, '고정 조합 선택 기록')
  await expect(page.getByTestId('portfolio-selection')).toContainText('승인·예산 연결 전')
  await page.reload()
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click(page, '서버 조합 CSV 받기')
  await expect(page.getByLabel('서버 조합 CSV 본문')).toContainText('fingerprint')
  await evidence(page, request, 'S08-portfolio')
  await open(page, 'economics')
  await click(page, '비용 가정 원장 개정 저장')
  await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 1')
  await click(page, '서버 TC 미리보기')
  await click(page, '서버 TC 고정 저장')
  await click(page, '고정 저장 확인')
  await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  await expect(page.getByTestId('engine-artifact-hash')).toHaveText(/^[a-f0-9]{64}$/)
  await click(page, '서버 전체 CSV 받기')
  await expect(page.getByLabel('서버 CSV 본문')).toContainText(
    await page.getByTestId('tca-fingerprint').innerText(),
  )
  const oldFingerprint = await page.getByTestId('tca-fingerprint').innerText()
  await page.getByLabel('월간 API 비용 가정').fill('6000000')
  await click(page, '비용 가정 원장 개정 저장')
  await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(oldFingerprint)
  await page.reload()
  await expect(page.getByTestId('editable-ledger-revision')).toContainText('세대 2')
  await expect(page.getByLabel('월간 API 비용 가정')).toHaveValue('6000000')
  await expect(page.getByTestId('tca-fingerprint')).toHaveText(oldFingerprint)
  await click(page, '서버 전체 CSV 받기')
  await expect(page.getByLabel('서버 CSV 본문')).toContainText(oldFingerprint)
  await evidence(page, request, 'S04-tca-csv')
  await open(page, 'actuals')
  await expect(page.getByRole('region', { name: '서버 실적 확인·정정', exact: true })).toBeVisible()
  await evidence(page, request, 'S10-actuals')
  await open(page, 'product')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 1')
  await page.getByLabel('완료당 가격 가정').fill('1100')
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  await click(page, '서버 상품 조건 미리보기')
  await expect(page.getByTestId('commercial-preview')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 2')
  await expect(page.getByLabel('완료당 가격 가정')).toHaveValue('1100')
  await page.getByLabel('합성 범위의 완전 원가 가정 확인').check()
  await click(page, '상품 조건 개정 저장')
  await expect(page.getByTestId('commercial-plan-revision')).toContainText('세대 3')
  await click(page, '서버 상품 조건 미리보기')
  await expect(page.getByTestId('commercial-preview')).toContainText('예상 매출 18700000 KRW')
  await expect(page.getByTestId('commercial-preview')).toContainText('범위 차익 -1300000')
  await evidence(page, request, 'S11-product')
})
test('현재 권리 회수·복원과 서버 실패는 화면 결과를 지우고 입력을 유지한다', async ({
  page,
  request,
}) => {
  await open(page, 'operations')
  await click(page, '운영 공수 개정 저장')
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  await control(request, { role: 'viewer' })
  await page.getByLabel('수용 비율').fill('0.65')
  await click(page, '운영 공수 개정 저장')
  await expect(
    page.getByRole('alert').filter({ hasText: '현재 권한으로 이 자료를 확인할 수 없습니다.' }),
  ).toBeVisible()
  const deniedDetails = page.locator('details').filter({ hasText: 'HTTP 403' })
  await deniedDetails.getByText('오류 상세', { exact: true }).click()
  await expect(deniedDetails).toContainText('HTTP 403')
  await expect(page.getByTestId('operating-revision')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: '운영 공수 개정 저장', exact: true }),
  ).toBeDisabled()
  await expect(page.getByLabel('수용 비율')).toHaveValue('0.65')
  await control(request, { role: 'admin' })
  await click(page, '현재 권한으로 운영 다시 조회')
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  await control(request, { failure: true })
  await click(page, '운영 공수 개정 저장')
  await expect(
    page.getByRole('alert').filter({ hasText: '서버 오류로 처리 결과를 확인하지 못했습니다.' }),
  ).toBeVisible()
  const failureDetails = page.locator('details').filter({ hasText: 'HTTP 503' })
  await failureDetails.getByText('오류 상세', { exact: true }).click()
  await expect(failureDetails).toContainText('HTTP 503')
  await expect(page.getByLabel('수용 비율')).toHaveValue('0.65')
  await control(request, { failure: false })
  await click(page, '현재 권한으로 운영 다시 조회')
  await expect(page.getByTestId('operating-revision')).toBeVisible()
  await evidence(page, request, 'failure-input-preserved')
})
test('11개 실제 서버 화면의 320px 모바일·뒤로가기', async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  for (const id of Object.keys(names) as (keyof typeof names)[]) {
    await open(page, id)
    if (id === 'operations') {
      await page.getByLabel('수용 비율').fill('0.65')
      await click(page, '운영 공수 개정 저장')
      await expect(page.getByTestId('operating-revision')).toContainText('세대 1')
      await page.reload()
      await expect(page.getByLabel('수용 비율')).toHaveValue('0.65')
      await expect(page.getByTestId('operating-revision')).toContainText('세대 1')
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
    await evidence(page, request, `mobile-${id}`)
  }
  await page
    .locator('summary')
    .filter({ hasText: `${names.product} · 화면 이동` })
    .click()
  await page
    .getByRole('navigation', { name: '서버 11개 화면' })
    .getByRole('link', { name: names.service, exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: names.service, level: 1, exact: true }),
  ).toBeVisible()
  await page.goBack()
  await expect(
    page.getByRole('heading', { name: names.product, level: 1, exact: true }),
  ).toBeVisible()
})

test('가정 계약 strict 서버 저장·정정 계약', async ({ page, request }) => {
  await open(page, 'contracts')
  await click(page, '서버 계약 개정 저장')
  await expect(page.getByTestId('investment-revision')).toContainText('세대 1')
  await page.getByLabel('계약 이름').fill('정정 합성 계약')
  await click(page, '서버 계약 개정 저장')
  await expect(page.getByTestId('investment-revision')).toContainText('세대 2')
  await page.reload()
  await expect(page.getByTestId('investment-revision')).toContainText('정정 합성 계약')
  await evidence(page, request, 'S07-contract')
})
