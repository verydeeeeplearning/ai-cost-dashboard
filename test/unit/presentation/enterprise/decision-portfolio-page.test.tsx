import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Page from '@/app/enterprise/[organizationId]/portfolios/[portfolioId]/decision/page'
import PortfolioPage from '@/app/enterprise/[organizationId]/portfolios/[portfolioId]/page'
import { uid } from '../../../support/decision-portfolio-ui'

const config = vi.hoisted(() => ({ auth: false }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
}))
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({ config: { auth: config.auth ? {} : null } }),
  getEnterpriseCapabilities: () => ({}),
}))
vi.mock('@/app/enterprise/decision-portfolio-page-client', () => ({
  DecisionPortfolioPageClient: (props: unknown) => (
    <pre data-testid="portfolio-client">{JSON.stringify(props)}</pre>
  ),
}))

describe('투자 조합 검토 페이지 진입', () => {
  const params = Promise.resolve({ organizationId: uid(100), portfolioId: uid(200) })
  it('기존 저장 조합 주소를 같은 조합의 검토 화면으로 연결합니다', async () => {
    await expect(
      PortfolioPage({
        params,
        searchParams: Promise.resolve({
          dataMode: 'demo',
          evaluationId: uid(700),
          fingerprint: 'a'.repeat(64),
        }),
      }),
    ).rejects.toThrow(
      `REDIRECT:/enterprise/${uid(100)}/portfolios/${uid(200)}/decision?dataMode=demo&evaluationId=${uid(700)}&fingerprint=${'a'.repeat(64)}`,
    )
  })
  it('로그인 미설정과 고객 연결 보류 안내를 유지합니다', async () => {
    config.auth = false
    const mounted = render(await Page({ params, searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeTruthy()
    mounted.unmount()
    render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'customer' }) }))
    expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
  })
  it('URL의 평가와 비교 ID 및 지문을 복원하고 최신 평가를 선택하지 않습니다', async () => {
    config.auth = true
    const query = {
      evaluationId: uid(700),
      fingerprint: 'a'.repeat(64),
      comparisonEvaluationId: uid(701),
      comparisonFingerprint: 'b'.repeat(64),
    }
    const mounted = render(await Page({ params, searchParams: Promise.resolve(query) }))
    const props = JSON.parse(screen.getByTestId('portfolio-client').textContent!)
    expect(props.initialEvaluation).toEqual({
      id: query.evaluationId,
      fingerprint: query.fingerprint,
    })
    expect(props.initialComparison).toEqual({
      id: query.comparisonEvaluationId,
      fingerprint: query.comparisonFingerprint,
    })
    mounted.unmount()
    render(await Page({ params, searchParams: Promise.resolve({}) }))
    expect(
      JSON.parse(screen.getByTestId('portfolio-client').textContent!).initialEvaluation,
    ).toBeUndefined()
  })
  it.each([
    { evaluationId: uid(700) },
    { fingerprint: 'a'.repeat(64) },
    { comparisonEvaluationId: uid(701), comparisonFingerprint: 'b'.repeat(64) },
    { evaluationId: [uid(700), uid(701)], fingerprint: 'a'.repeat(64) },
    { dataMode: ['demo', 'customer'] },
  ])('잘못된 고정 평가 주소를 거부합니다: %j', async (query) => {
    await expect(Page({ params, searchParams: Promise.resolve(query) })).rejects.toThrow(
      'NOT_FOUND',
    )
  })
})
