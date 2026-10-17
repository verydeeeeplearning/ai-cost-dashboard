import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Page from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/workspace/page'
import { uid } from '../../domain/enterprise/decision-fixtures'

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
  getServerContainer: () => ({ config: { auth: null } }),
  getEnterpriseCapabilities: () => ({}),
}))

describe('안건 검토 URL과 고객 연결 보류', () => {
  const params = Promise.resolve({ organizationId: uid(100), caseId: uid(3) })
  it('기존 로그인 환경이 없으면 보호 API를 여는 client 대신 연결 안내를 표시한다', async () => {
    render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'demo' }) }))
    expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '자동 자료로 기준안 평가' })).toBeNull()
  })
  it('고객 mode는 기존 연결 보류 화면을 유지하고 중복 평가 query를 거부한다', async () => {
    render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'customer' }) }))
    expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
    await expect(
      Page({ params, searchParams: Promise.resolve({ evaluationRunId: [uid(10), uid(11)] }) }),
    ).rejects.toThrow('NOT_FOUND')
  })
  it.each([
    { paymentClassificationId: uid(610) },
    { evaluationRunId: uid(10), paymentClassificationId: 'invalid' },
    { evaluationRunId: uid(10), paymentClassificationId: [uid(610), uid(611)] },
    { macroAlternativeId: uid(2) },
    { evaluationRunId: uid(10), macroAlternativeId: uid(2) },
    { evaluationRunId: uid(10), fingerprint: 'a'.repeat(64), macroPolicyId: uid(810) },
    {
      evaluationRunId: uid(10),
      fingerprint: 'a'.repeat(64),
      macroAlternativeId: uid(2),
      macroPolicyId: [uid(810), uid(811)],
    },
  ])('평가에 묶이지 않거나 잘못된 지급 분류 query를 거부한다: %j', async (query) => {
    await expect(Page({ params, searchParams: Promise.resolve(query) })).rejects.toThrow(
      'NOT_FOUND',
    )
  })
})
