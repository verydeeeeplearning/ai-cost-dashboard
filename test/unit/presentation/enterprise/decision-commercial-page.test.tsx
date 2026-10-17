import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Page from '@/app/enterprise/[organizationId]/commercial-plans/[planRevisionId]/page'
import { uid } from '../../domain/enterprise/decision-fixtures'
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))
vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({ config: { auth: null } }),
  getEnterpriseCapabilities: () => ({ revenue: true }),
}))
vi.mock('@/app/enterprise/decision-commercial-page-client', () => ({
  DecisionCommercialPageClient: () => <p>보호된 상품 화면</p>,
}))
const params = Promise.resolve({ organizationId: uid(100), planRevisionId: uid(500) })
it.each([
  { revenueRevisionId: 'invalid' },
  { revenueRevisionId: [uid(600), uid(601)] },
  { recognitionPolicy: 'guessed' },
  { recognitionPolicy: ['cash_received', 'service_period'] },
])('잘못된 고정 매출·인식 기준 query를 거부합니다: %j', async (query) => {
  await expect(Page({ params, searchParams: Promise.resolve(query) })).rejects.toThrow('NOT_FOUND')
})
it('로그인 설정 전에는 보호 API 대신 연결 안내를 제공합니다', async () => {
  render(
    await Page({ params, searchParams: Promise.resolve({ recognitionPolicy: 'cash_received' }) }),
  )
  expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeInTheDocument()
  expect(screen.queryByText('보호된 상품 화면')).toBeNull()
})
it('customer 모드는 기존 고객 연결 보류를 유지합니다', async () => {
  render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'customer' }) }))
  expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
})
