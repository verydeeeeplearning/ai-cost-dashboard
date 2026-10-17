import { enterpriseUiOutputRoot } from '../../support/enterprise-ui-runtime-paths'
import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'

const headers = { Authorization: 'Bearer synthetic-session', 'x-ui-next-http': '1' }
const base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
test.skip(
  process.env.ENTERPRISE_UI_NEXT_HTTP !== 'true',
  '격리 Next·합성 SQL 전용 설정에서 실행합니다.',
)

test('완전 비용 합성 안건의 양의 승인 한도를 확인하고 미산정 기준·잘못된 금액은 저장하지 않습니다', async ({
  page,
  request,
}) => {
  const seedResponse = await request.get('/__ui-fixture/repair-portfolio', { headers })
  expect(seedResponse.status()).toBe(200)
  const seed = await seedResponse.json(),
    portfolioId = seed.portfolio.identity.id
  const current = async () => {
    const response = await request.get(
      `${base}/portfolios/${portfolioId}/authorizations?dataMode=demo`,
      { headers },
    )
    expect(response.status(), await response.text()).toBe(200)
    return response.json()
  }
  const click = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeEnabled()
    await button.click()
  }
  const portfolioRead = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return (
      response.request().method() === 'GET' &&
      url.pathname === `${base}/portfolios/${portfolioId}` &&
      url.searchParams.get('dataMode') === 'demo'
    )
  })
  await page.goto(`/enterprise/synthetic-server/screens/portfolio?portfolio=${portfolioId}`)
  const portfolioResponse = await portfolioRead
  expect(portfolioResponse.status(), await portfolioResponse.text()).toBe(200)
  const stored = (await portfolioResponse.json()) as InvestmentServerView
  expect(stored.identity.id).toBe(portfolioId)
  expect(stored.revision.id).toBe(seed.portfolio.revision.id)
  await expect(page.getByTestId('investment-revision')).toContainText(seed.portfolio.revision.id)
  await click('서버 조합 미리보기')
  await click('서버 조합 고정 저장')
  await click('조합 고정 저장 확인')
  await expect(page.getByTestId('portfolio-fingerprint')).toBeVisible()
  await click('고정 조합 선택 기록')
  await expect(page.getByTestId('portfolio-selection')).toContainText('selected')
  expect(await current()).toBeNull()
  await page.getByLabel('투자 승인 이유').fill('완전 비용 합성 안건의 독립 승인 한도 시험')
  await page.getByLabel('투자 승인 비용 기준').selectOption('cash')
  await expect(page.getByTestId('investment-approval-amount-preview')).toContainText('미산정')
  await expect(
    page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  ).toBeDisabled()
  await page.getByLabel('투자 승인 비용 기준').selectOption('period_cost')
  await page.getByLabel('투자 승인 한도 가정').fill('-1')
  await expect(
    page.getByRole('button', { name: '독립 투자 승인 확인', exact: true }),
  ).toBeDisabled()
  await page.getByLabel('투자 승인 한도 가정').fill('2000000')
  await click('독립 투자 승인 확인')
  await expect(page.getByTestId('investment-approval-confirm-amount')).toContainText('2000000 KRW')
  await click('투자 승인 취소')
  expect(await current()).toBeNull()
  await click('독립 투자 승인 확인')
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/portfolios/${portfolioId}/authorizations`) &&
      r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: '합성 투자 승인 저장', exact: true }).dblclick()
  const response = await created
  expect(response.status(), await response.text()).toBe(201)
  const approval = await response.json()
  expect(approval.limit).toEqual({ amount: '2000000', currency: 'KRW' })
  expect(approval.budgetBasis).toBe('period_cost')
  expect(await current()).toEqual(approval)
  await expect(page.getByTestId('investment-authorization')).toContainText('2000000 KRW')
  await page.reload()
  await expect(page.getByTestId('investment-authorization')).toContainText(approval.id)
  expect(await current()).toEqual(approval)
  const out = resolve(enterpriseUiOutputRoot('output/enterprise-ui-v6v7/final'))
  await mkdir(out, { recursive: true })
  await writeFile(
    resolve(out, 'approval-amount-evidence.json'),
    JSON.stringify(
      {
        scope:
          '실제 Next·SQL의 별도 완전 비용 합성 안건 승인; 공급 부분합 승인이나 P06 연결 증거가 아님',
        portfolioId,
        definitionId: seed.definitionId,
        requirementId: seed.requirementId,
        boundaryId: seed.boundaryId,
        approval,
      },
      null,
      2,
    ),
  )
})
