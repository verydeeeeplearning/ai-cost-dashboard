import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DecisionPortfolioPageClient } from '@/app/enterprise/decision-portfolio-page-client'
import { uid } from '../../../support/decision-portfolio-ui'

const state = vi.hoisted(() => ({
  sessionId: 'session-one',
  userId: 'actor-one',
  permissions: ['enterprise.read'],
  organizationId: '00000000-0000-4000-8000-000000000100',
  replace: vi.fn(),
}))
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ sessionId: state.sessionId }) }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/enterprise/org/portfolios/portfolio/decision',
  useRouter: () => ({ replace: state.replace }),
  useSearchParams: () => new URLSearchParams('dataMode=demo'),
}))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => ({}) }))
vi.mock('@/app/use-platform-organization', () => ({
  usePlatformOrganization: () => ({
    isLoaded: true,
    isSignedIn: true,
    error: null,
    reload: vi.fn(),
    me: {
      user: { id: state.userId },
      organizations: [{ id: state.organizationId, permissions: state.permissions }],
    },
  }),
}))
vi.mock('@/app/platform-page-gate', () => ({
  PlatformPageGate: ({ children }: { children: React.ReactNode }) => children,
}))
vi.mock('@/app/enterprise/decision-portfolio-client', () => ({
  DecisionPortfolioClient: ({
    identityKey,
    onSelection,
  }: {
    identityKey: string
    onSelection: (
      evaluation: { id: string; fingerprint: string } | undefined,
      comparison: { id: string; fingerprint: string } | undefined,
    ) => void
  }) => (
    <div>
      <span data-testid="identity">{identityKey}</span>
      <button
        onClick={() =>
          onSelection(
            { id: 'eval', fingerprint: 'hash' },
            { id: 'comparison', fingerprint: 'comparison-hash' },
          )
        }
      >
        평가 선택
      </button>
      <button onClick={() => onSelection(undefined, undefined)}>선택 해제</button>
    </div>
  ),
}))

describe('투자 조합 페이지 인증 문맥과 주소', () => {
  it('session·actor·조직·권한을 조회 identity에 포함하고 권한 회수 시 client를 제거합니다', () => {
    state.permissions = ['enterprise.read']
    const props = { organizationId: state.organizationId, portfolioId: uid(200) }
    const mounted = render(<DecisionPortfolioPageClient {...props} />)
    expect(screen.getByTestId('identity')).toHaveTextContent(
      `session-one:actor-one:${state.organizationId}:enterprise.read`,
    )
    state.sessionId = 'session-two'
    state.userId = 'actor-two'
    mounted.rerender(<DecisionPortfolioPageClient {...props} />)
    expect(screen.getByTestId('identity')).toHaveTextContent('session-two:actor-two:')
    state.permissions = []
    mounted.rerender(<DecisionPortfolioPageClient {...props} />)
    expect(screen.queryByTestId('identity')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('조회 권한')
  })
  it('명시 평가와 비교 지문을 주소에 저장하고 해제 시 참조를 함께 지웁니다', async () => {
    state.permissions = ['enterprise.read']
    state.replace.mockClear()
    const user = userEvent.setup()
    render(
      <DecisionPortfolioPageClient organizationId={state.organizationId} portfolioId={uid(200)} />,
    )
    await user.click(screen.getByRole('button', { name: '평가 선택' }))
    expect(state.replace).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'evaluationId=eval&fingerprint=hash&comparisonEvaluationId=comparison&comparisonFingerprint=comparison-hash',
      ),
    )
    await user.click(screen.getByRole('button', { name: '선택 해제' }))
    expect(state.replace).toHaveBeenLastCalledWith(
      '/enterprise/org/portfolios/portfolio/decision?dataMode=demo',
    )
  })
})
