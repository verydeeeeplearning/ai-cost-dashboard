// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServerContractPrepaymentPanel } from '@/app/enterprise/server/server-contract-prepayment-panel'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentContractPrepayment,
} from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { timelineFixture, transitionScope } from '../../support/contract-transition-fixture'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'

type Contract = Extract<
  InvestmentServerView['revision'],
  { readonly paymentEvents: readonly unknown[] }
>
const template = investmentToJson(timelineFixture().keep[0]!.contract) as Contract
const contract: Contract = {
  ...template,
  recognitionPolicyRevisionId: '33333333-3333-4333-8333-333333333333',
  effectivePeriod: {
    start: '2026-09-30T15:00:00.000Z',
    end: '2027-01-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  },
  paymentEvents: template.paymentEvents.map((event) => ({
    ...event,
    paymentStatus: 'due',
    confidence: 'hypothesis',
  })),
}
const money = (amount: string) => ({ amount, currency: 'KRW' })
function packet(unused = '2000000'): InvestmentContractPrepayment {
  return {
    format: 'ai-cost-dashboard/contract-prepayment-preview',
    version: 1,
    engineVersion: 'enterprise-investment-preview-1.0.0',
    inputManifest: {},
    inputHash: 'a'.repeat(64),
    resultHash: 'b'.repeat(64),
    fingerprint: 'c'.repeat(64),
    persisted: false,
    authorizationCreated: false,
    result: {
      ...transitionScope,
      asOf: '2026-10-31T15:00:00.000Z',
      asOfMonth: '2026-11',
      policyVersion: 'contract-prepayment-preview/1',
      servicePeriod: contract.effectivePeriod,
      serviceMonths: 3,
      elapsedMonths: 1,
      prepaidBasis: money('3000000'),
      paymentStatus: 'due',
      paymentConfirmed: false,
      confidence: 'hypothesis',
      monthlyRecognition: [money('1000000'), money('1000000'), money('1000000')],
      recognized: money('1000000'),
      unused: money(unused),
      futurePayments: money('1000000'),
      contractObligations: {
        confirmed: money('0'),
        hypothetical: money('4000000'),
        futureConfirmed: money('0'),
        futureHypothetical: money('1000000'),
      },
      refundable: {
        status: 'unknown',
        reasonCode: 'REFUND_TERMS_UNCONFIRMED',
        missingFields: ['refund'],
      },
      refundPolicy: 'unknown',
      refundBasis: 'management_assumption',
      paymentCreated: false,
      syntheticDependency: true,
      claimEligibility: { actualRefund: false, realizedSavings: false },
    },
  }
}
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('계약의 선납 원가 조회', () => {
  it('서비스 시간대의 월과 지급 사건만 보내며 미사용액과 환급 미확인을 구분한다', async () => {
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractPrepayment')
      .mockResolvedValue(packet())
    render(<ServerContractPrepaymentPanel scope={transitionScope} contract={contract} />)
    expect((screen.getByLabelText('비용을 확인할 월') as HTMLInputElement).value).toBe('2026-10')
    fireEvent.change(screen.getByLabelText('비용을 확인할 월'), { target: { value: '2026-11' } })
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    const result = await screen.findByLabelText('선납 원가 결과')
    expect(call.mock.calls[0]?.[1]).toMatchObject({
      contract: { entityId: contract.entityId, revisionId: contract.id },
      asOfMonth: '2026-11',
      refundPolicy: 'unknown',
    })
    expect(call.mock.calls[0]?.[1]).not.toHaveProperty('prepaid')
    expect(result.textContent).toContain('지급 계획 금액 3,000,000 KRW')
    expect(result.textContent).toContain('미사용 기간 금액2,000,000 KRW')
    expect(result.textContent).toContain('환급 조건 검토액조건 미확인')
    expect(result.textContent).not.toMatch(/시연용|mock|합성|지급 확인 금액/)
    fireEvent.change(screen.getByLabelText('환급 조건 가정'), {
      target: { value: 'non_refundable' },
    })
    expect(screen.queryByLabelText('선납 원가 결과')).toBeNull()
  })
  it('다른 고정 개정으로 이동하면 늦은 이전 응답과 입력이 남지 않는다', async () => {
    let resolve!: (value: InvestmentContractPrepayment) => void
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractPrepayment')
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done
          }),
      )
      .mockResolvedValue(packet('1000000'))
    const ui = render(<ServerContractPrepaymentPanel scope={transitionScope} contract={contract} />)
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    expect(call).toHaveBeenCalledTimes(1)
    const oldSignal = call.mock.calls[0]?.[2]
    const next = { ...contract, id: '44444444-4444-4444-8444-444444444444' }
    ui.rerender(<ServerContractPrepaymentPanel scope={transitionScope} contract={next} />)
    expect(oldSignal?.aborted).toBe(true)
    resolve(packet())
    await waitFor(() => expect(screen.queryByLabelText('선납 원가 결과')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    await screen.findByLabelText('선납 원가 결과')
    expect(call.mock.calls[1]?.[1].contract.revisionId).toBe(next.id)
    expect(screen.getByLabelText('선납 원가 결과').textContent).toContain(
      '미사용 기간 금액1,000,000 KRW',
    )
  })
  it('인식 정책 없는 계약에서는 계산을 호출하지 않는다', () => {
    const call = vi.spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractPrepayment')
    render(
      <ServerContractPrepaymentPanel
        scope={transitionScope}
        contract={{ ...contract, recognitionPolicyRevisionId: null }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    expect(call).not.toHaveBeenCalled()
  })
  it('재조회 권한 오류가 나면 기존 금액을 제거하고 선택한 월을 유지한다', async () => {
    vi.spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractPrepayment')
      .mockResolvedValueOnce(packet())
      .mockRejectedValueOnce(new Error('현재 이용권을 확인해 주세요.'))
    render(<ServerContractPrepaymentPanel scope={transitionScope} contract={contract} />)
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    await screen.findByLabelText('선납 원가 결과')
    fireEvent.change(screen.getByLabelText('비용을 확인할 월'), { target: { value: '2026-12' } })
    fireEvent.click(screen.getByRole('button', { name: '선납 원가 미리보기' }))
    await screen.findByRole('alert')
    expect(screen.queryByLabelText('선납 원가 결과')).toBeNull()
    expect((screen.getByLabelText('비용을 확인할 월') as HTMLInputElement).value).toBe('2026-12')
  })
})
