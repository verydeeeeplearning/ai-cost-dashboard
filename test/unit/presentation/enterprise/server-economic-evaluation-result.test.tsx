import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import { ServerEconomicEvaluationResult } from '@/app/enterprise/server/server-economic-evaluation-result'
vi.mock('@/app/enterprise/server/server-review-output-client', () => ({
  ServerReviewOutputPanel: ({ target }: { target: unknown }) => (
    <output data-testid="economic-report-target">{JSON.stringify(target)}</output>
  ),
}))
import { economicRevision as revision } from '../../../support/enterprise-ui-economic'
describe('native Economic 결과 표시와 고정 보고 대상', () => {
  it('전체 미산정과 알려진 부분, 성과·가치·ROI의 서로 다른 상태 및 native manifest를 보존한다', () => {
    render(
      <ServerEconomicEvaluationResult
        revision={revision}
        returnPath="/enterprise/synthetic-server/prepare-customer-review"
      />,
    )
    const panel = screen.getByRole('region', { name: '서버 고정 경제성 결과' })
    expect(panel).toHaveTextContent('COST_INCOMPLETE')
    expect(panel).toHaveTextContent('알려진 부분 10 USD')
    expect(panel).toHaveTextContent('성과 calculated · 1')
    expect(panel).toHaveTextContent('가치 unknown')
    expect(panel).toHaveTextContent('ROI unknown')
    expect(panel).not.toHaveTextContent(/비용 unknown · 0 USD/)
    expect(panel).toHaveTextContent('합성 의존 true')
    const target = JSON.parse(screen.getByTestId('economic-report-target').textContent!)
    expect(target.scope.dataMode).toBe('customer')
    expect(target.expectedFingerprint).toBe(revision.payloadHash)
    expect(target.expectedFingerprint).not.toBe(revision.document.resultHash)
    expect(target.returnPeriod).toEqual(revision.document.period)
  })
  it('새 calculated 값은 서버 문자열을 그대로 표시하고 투자 가정 ROI를 실현 성과로 표시하지 않는다', () => {
    const next: EconomicEvaluationRevision = {
      ...revision,
      document: {
        ...revision.document,
        cost: {
          status: 'calculated',
          amount: '20',
          knownPartial: null,
          reasonCode: null,
          missingFields: [],
        },
        roi: {
          status: 'calculated',
          ratio: '0.2',
          basis: 'investment_assumption',
          reasonCode: null,
        },
      },
    }
    render(<ServerEconomicEvaluationResult revision={next} />)
    const panel = screen.getByRole('region', { name: '서버 고정 경제성 결과' })
    expect(panel).toHaveTextContent('비용 calculated · 20 USD')
    expect(panel).toHaveTextContent('ROI calculated · 0.2')
    expect(panel).toHaveTextContent('investment_assumption')
    expect(panel).not.toHaveTextContent('실현 ROI')
  })
})
