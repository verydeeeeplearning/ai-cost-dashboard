import { expect, type Page } from '@playwright/test'
export async function click(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true })
  await expect(button).toBeEnabled()
  await button.click()
}
async function categoryScope(page: Page, included: string[]) {
  const summary = page.getByText('비용 포함 분류와 기간 편집', { exact: true })
  if (!(await summary.evaluate((element) => element.parentElement?.hasAttribute('open'))))
    await summary.click()
  const names = [
    '월간 API',
    'AI 좌석',
    '컴퓨팅',
    '시설·전력',
    '데이터·검색',
    '플랫폼',
    '인력',
    '보안·통제',
    '모델 개발',
    '교육비',
    '유지·지원',
  ]
  for (const name of names) {
    await page
      .getByLabel(`포함 분류 · ${name}`)
      .selectOption(included.includes(name) ? 'included' : 'not_applicable')
    if (!included.includes(name))
      await page
        .getByLabel(`경계 사유 · ${name}`, { exact: true })
        .fill('이 합성 검토 범위에서 적용 불가를 명시적으로 확인')
  }
}
export async function laborUnknown(page: Page) {
  await page.getByLabel('추가 비용 분류').selectOption('personnel')
  await click(page, '비용 행 추가')
  await page.getByLabel('추가 비용 분류').selectOption('change_management')
  await click(page, '비용 행 추가')
  await click(page, '이 비용 행 삭제 · 월간 API')
  await page.getByLabel('수량·단가 입력 · 인력', { exact: true }).check()
  await page.getByLabel('단가 · 인력', { exact: true }).fill('9000000')
  await page.getByLabel('수량 · 인력', { exact: true }).fill('6')
  await categoryScope(page, ['인력', '교육비'])
  await page.getByLabel('비용 경계 종료 시각').fill('2027-04-01T00:00:00.000Z')
  await page.getByLabel('서비스 종료 · 인력').fill('2027-04-01T00:00:00.000Z')
  await click(page, '비용 가정 원장 개정 저장')
  await expect(page.getByTestId('editable-ledger-revision')).toBeVisible()
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-total')).toContainText('확인 부분 54,000,000 KRW')
  await expect(page.getByTestId('tc-preview-total')).toContainText('미산정')
  await expect(page.getByText(/포함 범위 부분 · 누락 1개/)).toBeVisible()
  await expect(page.getByLabel('교육비 가정', { exact: true })).toHaveValue('')
}
export async function decimalGoodput(page: Page) {
  await click(page, '비용 초안 초기화')
  await click(page, '초안 초기화 확인')
  await categoryScope(page, ['월간 API'])
  await page.getByLabel('월간 API 비용 가정').fill('1')
  await click(page, '비용 가정 원장 개정 저장')
  await page.getByLabel('예상 유효 결과').fill('0.001')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('1,000 KRW')
  await page.getByLabel('예상 유효 결과').fill('1000')
  await click(page, '서버 TC 미리보기')
  await expect(page.getByTestId('tc-preview-unit-cost')).toContainText('0.001 KRW')
}
