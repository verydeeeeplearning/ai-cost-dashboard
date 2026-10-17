import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Page from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/follow-up/page'
import { uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))
vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({ config: { auth: null } }),
}))
vi.mock('@/app/enterprise/decision-followup-page-client', () => ({
  DecisionFollowupPageClient: () => <p>보호된 후속 화면</p>,
}))
const params = Promise.resolve({ organizationId: uid(100), caseId: uid(3) })
it.each([
  { decisionRecordId: 'invalid' },
  { decisionRecordId: [uid(10), uid(11)] },
  { decisionRecordId: uid(10), comparisonId: [uid(12), uid(13)] },
  { decisionRecordId: uid(10), comparisonId: 'invalid' },
])('잘못되거나 중복된 고정 선택 query를 거부합니다: %j', async (query) => {
  await expect(Page({ params, searchParams: Promise.resolve(query) })).rejects.toThrow('NOT_FOUND')
})
it('로그인 구성 전에는 보호된 API를 열지 않고 연결 안내를 제공합니다', async () => {
  render(await Page({ params, searchParams: Promise.resolve({ decisionRecordId: uid(10) }) }))
  expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeInTheDocument()
  expect(screen.queryByText('보호된 후속 화면')).toBeNull()
})
it('customer 링크는 고객 연결 보류 화면을 유지합니다', async () => {
  render(
    await Page({
      params,
      searchParams: Promise.resolve({ decisionRecordId: uid(10), dataMode: 'customer' }),
    }),
  )
  expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
})
