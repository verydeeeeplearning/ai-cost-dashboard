import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Page from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/review/page'
import { uid } from '../../domain/enterprise/decision-fixtures'

const config = vi.hoisted(() => ({ auth: false, tca: true, decisionEvaluations: true }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({ config: { auth: config.auth ? {} : null } }),
  getEnterpriseCapabilities: () => ({
    tca: config.tca,
    decision_evaluations: config.decisionEvaluations,
  }),
}))
vi.mock('@/app/enterprise/decision-review-page-client', () => ({
  DecisionReviewPageClient: (props: unknown) => (
    <pre data-testid="review-client">{JSON.stringify(props)}</pre>
  ),
}))

describe('결정 검토 페이지의 고정 평가 진입 경계', () => {
  const route = { organizationId: uid(100), caseId: uid(3) }
  const params = Promise.resolve(route)
  const fixed = { evaluationRunId: uid(10), fingerprint: 'a'.repeat(64) }
  beforeEach(() => {
    config.auth = false
    config.tca = true
    config.decisionEvaluations = true
  })

  it('로그인 설정이 없으면 연결 안내만 표시합니다', async () => {
    render(await Page({ params, searchParams: Promise.resolve({ ...fixed, dataMode: 'demo' }) }))
    expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeTruthy()
    expect(screen.queryByTestId('review-client')).toBeNull()
  })

  it('고객 자료는 연결 보류 화면을 표시하고 검토 client를 만들지 않습니다', async () => {
    config.auth = true
    render(
      await Page({ params, searchParams: Promise.resolve({ ...fixed, dataMode: 'customer' }) }),
    )
    expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('review-client')).toBeNull()
  })

  it('정확한 고정 평가를 복원하고 조직·안건·평가 ID를 정규화합니다', async () => {
    config.auth = true
    const upper = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'
    render(
      await Page({
        params: Promise.resolve({ organizationId: upper, caseId: upper }),
        searchParams: Promise.resolve({ evaluationRunId: upper, fingerprint: fixed.fingerprint }),
      }),
    )
    expect(JSON.parse(screen.getByTestId('review-client').textContent!)).toEqual({
      organizationId: upper.toLowerCase(),
      caseId: upper.toLowerCase(),
      evaluationRunId: upper.toLowerCase(),
      fingerprint: fixed.fingerprint,
      writerEnabled: true,
    })
  })

  it.each(['tca', 'decisionEvaluations'] as const)(
    '필수 기능 %s가 꺼져 있으면 쓰기를 제한합니다',
    async (capability) => {
      config.auth = true
      config[capability] = false
      render(await Page({ params, searchParams: Promise.resolve(fixed) }))
      expect(JSON.parse(screen.getByTestId('review-client').textContent!).writerEnabled).toBe(false)
    },
  )

  it.each([
    {},
    { evaluationRunId: fixed.evaluationRunId },
    { fingerprint: fixed.fingerprint },
    { ...fixed, evaluationRunId: 'bad-id' },
    { ...fixed, evaluationRunId: [fixed.evaluationRunId, uid(11)] },
    { ...fixed, fingerprint: '' },
    { ...fixed, fingerprint: 'g'.repeat(64) },
    { ...fixed, fingerprint: 'a'.repeat(63) },
    { ...fixed, fingerprint: [fixed.fingerprint, 'b'.repeat(64)] },
    { ...fixed, dataMode: 'invalid' },
    { ...fixed, dataMode: ['demo', 'customer'] },
    { ...fixed, paymentClassificationId: 'bad-id' },
    { ...fixed, paymentClassificationId: [uid(610), uid(611)] },
    { ...fixed, macroPolicyId: uid(810) },
    { ...fixed, macroAlternativeId: 'bad-id' },
    { ...fixed, macroAlternativeId: [uid(2), uid(3)] },
    { ...fixed, macroAlternativeId: uid(2), macroPolicyId: [uid(810), uid(811)] },
  ])('빠짐·오류·중복 query를 안내 화면보다 먼저 거절합니다: %j', async (query) => {
    await expect(Page({ params, searchParams: Promise.resolve(query) })).rejects.toThrow(
      'NOT_FOUND',
    )
  })

  it('명시 투자 정책과 대안을 같은 평가의 조회 문맥으로 복원합니다', async () => {
    config.auth = true
    render(
      await Page({
        params,
        searchParams: Promise.resolve({
          ...fixed,
          macroAlternativeId: uid(2),
          macroPolicyId: uid(810),
        }),
      }),
    )
    expect(
      JSON.parse(screen.getByTestId('review-client').textContent!).initialMacroSelection,
    ).toEqual({ alternativeRevisionId: uid(2), policyId: uid(810) })
  })

  it.each([
    { ...route, organizationId: 'bad-id' },
    { ...route, caseId: 'bad-id' },
  ])('잘못된 조직·안건 경로를 거절합니다: %j', async (invalid) => {
    await expect(
      Page({ params: Promise.resolve(invalid), searchParams: Promise.resolve(fixed) }),
    ).rejects.toThrow('NOT_FOUND')
  })
})
