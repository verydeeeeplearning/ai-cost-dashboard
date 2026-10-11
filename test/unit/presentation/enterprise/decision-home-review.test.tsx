import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DecisionHomeClient } from '@/app/enterprise/decision-home-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionHomeFixture, decisionHomeDetail } from '../../../support/decision-home-screen'

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
describe('홈의 검토 요청 작업 연결', () => {
  it('일반 변경 폼 대신 현재 접근 가능한 고정 안건의 검토 요청을 엽니다', async () => {
    const home = decisionHomeFixture()
    const detail = decisionHomeDetail(home)
    const review = {
      ...detail,
      item: { ...detail.item, managementKind: 'review_request' as const, canManage: false },
    }
    const fetcher = vi.fn(
      async (url: string | URL | Request) =>
        new Response(
          JSON.stringify(
            String(url).includes('/views/decision-home')
              ? { ...home, workItems: { ...home.workItems, items: [review.item] } }
              : review,
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    )
    const api = new PlatformApiClient({ getToken: async () => 'demo', fetcher })
    render(
      <DecisionHomeClient
        api={api}
        scope={home.context}
        identityKey="review-home-session"
        canManage
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: review.item.title }))
    const link = await screen.findByRole('link', { name: '검토 요청 열기' })
    expect(link).toHaveAttribute(
      'href',
      `${home.caseLinks[review.item.workItemId]!.href}#review-requests`,
    )
    expect(screen.queryByLabelText('변경 이유')).toBeNull()
  })
})
