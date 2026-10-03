import type { Page } from '@playwright/test'

/** 기존 계산의 회귀는 예시를 명시하고 상세 메뉴를 펼쳐 원래 화면 경로를 검사한다. */
export async function openExample(page: Page, path: string, expandDetails = true) {
  const url = new URL(path, 'http://localhost')
  if (!url.searchParams.has('s') && !url.searchParams.has('rev') && !url.searchParams.has('run'))
    url.searchParams.set('example', '1')
  const response = await page.goto(`${url.pathname}${url.search}${url.hash}`)
  const nav = page.getByRole('navigation', { name: '화면' })
  if (expandDetails) await nav.getByText('분석 도구', { exact: true }).click()
  return response
}
