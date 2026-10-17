import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DecisionHomeClient } from '@/app/enterprise/decision-home-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionHomeFixture } from '../../../support/decision-home-screen'

vi.mock('@/presentation/enterprise/enterprise-shell', () => ({
  EnterpriseIcon: () => null,
  EnterpriseShell: ({
    organizationLabel,
    children,
  }: {
    organizationLabel?: string
    children: React.ReactNode
  }) => (
    <div>
      <span>{organizationLabel ?? '조직명 미제공'}</span>
      {children}
    </div>
  ),
}))
vi.mock('@/app/enterprise/decision-header-tools', () => ({ DecisionHeaderTools: () => null }))

it('허용된 조직명을 셸에 전달하고 세션 교체 때 이전 조직명을 남기지 않습니다', async () => {
  const home = decisionHomeFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(home)
  const props = {
    api,
    scope: home.context,
    identityKey: 'allowed-session',
    organizationName: '허용된 합성 기업',
  }
  const ui = render(<DecisionHomeClient {...props} />)
  expect(await screen.findByText('허용된 합성 기업')).toBeInTheDocument()
  ui.rerender(
    <DecisionHomeClient {...props} identityKey="changed-session" organizationName={undefined} />,
  )
  expect(screen.queryByText('허용된 합성 기업')).toBeNull()
  expect(screen.getByText('조직명 미제공')).toBeInTheDocument()
})
