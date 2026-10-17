import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Page from '@/app/enterprise/[organizationId]/decision-cases/[caseId]/review/page'
import { uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
}))
vi.mock('@/infrastructure/config/server-container', () => ({
  getServerContainer: () => ({ config: { auth: {} } }),
  getEnterpriseCapabilities: () => ({ tca: true, decision_evaluations: true }),
}))
vi.mock('@/app/enterprise/decision-review-page-client', () => ({
  DecisionReviewPageClient: (props: unknown) => (
    <pre data-testid="review-context">{JSON.stringify(props)}</pre>
  ),
}))
vi.mock('@/app/enterprise/decision-workspace-page-client', () => ({
  DecisionWorkspacePageClient: () => <p data-testid="workspace-only">선택만 보이는 우회 화면</p>,
}))

describe('새 고정 pin의 D03 진입', () => {
  it('새 형식도 기존 검토·승인·예산 client에 명시 namespace와 같은 pin을 전달한다', async () => {
    const fixed = {
      evaluationRunId: uid(910),
      fingerprint: 'a'.repeat(64),
      contractVersion: 'token-supply-chain/1',
      paymentClassificationId: uid(980),
    }
    render(
      await Page({
        params: Promise.resolve({ organizationId: uid(100), caseId: uid(3) }),
        searchParams: Promise.resolve({ ...fixed, dataMode: 'demo' }),
      }),
    )
    expect(screen.queryByTestId('workspace-only')).not.toBeInTheDocument()
    expect(JSON.parse(screen.getByTestId('review-context').textContent!)).toMatchObject({
      organizationId: uid(100),
      caseId: uid(3),
      evaluationRunId: fixed.evaluationRunId,
      fingerprint: fixed.fingerprint,
      contractVersion: fixed.contractVersion,
      initialPaymentClassificationId: fixed.paymentClassificationId,
    })
  })
  it('구형 URL에는 새 contractVersion을 디폴트 주입하지 않는다', async () => {
    render(
      await Page({
        params: Promise.resolve({ organizationId: uid(100), caseId: uid(3) }),
        searchParams: Promise.resolve({
          evaluationRunId: uid(910),
          fingerprint: 'a'.repeat(64),
          dataMode: 'demo',
        }),
      }),
    )
    expect(JSON.parse(screen.getByTestId('review-context').textContent!)).not.toHaveProperty(
      'contractVersion',
    )
  })
})
