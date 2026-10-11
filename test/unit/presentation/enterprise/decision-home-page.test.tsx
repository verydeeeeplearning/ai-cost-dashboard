import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Page from '@/app/enterprise/[organizationId]/decision-home/page'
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
describe('검토 홈 진입과 고객 연결 보류', () => {
  const params = Promise.resolve({ organizationId: uid(100) })
  it('로그인 환경이 없으면 연결 안내를 표시하고 작업을 만들지 않는다', async () => {
    render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'demo' }) }))
    expect(screen.getByRole('heading', { name: '저장 공간 연결이 필요합니다' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '변경 저장' })).toBeNull()
  })
  it('고객 모드를 보류하고 중복 모드·잘못된 조직 주소를 거부한다', async () => {
    render(await Page({ params, searchParams: Promise.resolve({ dataMode: 'customer' }) }))
    expect(screen.getAllByText('고객 자료 연결 보류').length).toBeGreaterThan(0)
    await expect(
      Page({ params, searchParams: Promise.resolve({ dataMode: ['demo', 'customer'] }) }),
    ).rejects.toThrow('NOT_FOUND')
    await expect(
      Page({
        params: Promise.resolve({ organizationId: 'other' }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow('NOT_FOUND')
  })
})
