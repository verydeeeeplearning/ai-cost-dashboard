// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ServerContractTransitionPanel } from '@/app/enterprise/server/server-contract-transition-panel'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { contractTransitionResultDto } from '@/application/enterprise/dtos/contract-transition-preview'
import { evaluateContractTransitionTimeline } from '@/domain/enterprise/contract-transition-timeline'
import { timelineFixture, transitionScope } from '../../support/contract-transition-fixture'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
const f = timelineFixture(),
  contract = investmentToJson(f.keep[0]!.contract) as Extract<
    InvestmentServerView['revision'],
    { readonly paymentEvents: readonly unknown[] }
  >
const packet = (asOf = f.asOf) => ({
  format: 'ai-cost-dashboard/contract-transition-preview',
  version: 1,
  engineVersion: 'enterprise-investment-preview-1.0.0',
  inputManifest: { asOf },
  inputHash: 'a'.repeat(64),
  resultHash: 'b'.repeat(64),
  fingerprint: asOf,
  persisted: false,
  authorizationCreated: false,
  result: contractTransitionResultDto(evaluateContractTransitionTimeline({ ...f, asOf })),
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
function ready() {
  render(<ServerContractTransitionPanel scope={transitionScope} contract={contract} />)
  fireEvent.change(screen.getByLabelText('전환 계약 ID'), {
    target: { value: f.change[1]!.contract.entityId },
  })
  fireEvent.change(screen.getByLabelText('전환 계약 고정 개정'), {
    target: { value: f.change[1]!.contract.id },
  })
}
describe('네 지표가 같은 preview packet에서 갱신되는 전환 panel', () => {
  it('최초 비교 후 전환 시점 수정 시 이전 금액을 지우고 네 지표를 함께 다시 받는다', async () => {
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractTransition')
      .mockImplementation(async (_scope, input) => packet(input.asOf))
    ready()
    fireEvent.click(screen.getByRole('button', { name: '전환 영향 미리보기' }))
    await screen.findByLabelText('전환 영향 결과')
    expect(screen.getByTestId('transition-cash').textContent).toContain('6,100,000')
    fireEvent.change(screen.getByLabelText('전환 시점 (ISO)'), {
      target: { value: '2026-02-01T00:00:00Z' },
    })
    expect(screen.queryByLabelText('전환 영향 결과')).toBeNull()
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByTestId('transition-cash').textContent).toContain('2,100,000'),
    )
    expect(screen.getByTestId('transition-period-cost').textContent).toContain('3,050,000')
    expect(screen.getByTestId('transition-overlap').textContent).toContain('672')
    expect(screen.getByTestId('transition-obligations').textContent).toContain('2,100,000')
    expect(screen.queryByRole('button', { name: /저장/ })).toBeNull()
  })
  it('반복 클릭은 한 요청이며 취소 후 늦은 응답은 표시하지 않는다', async () => {
    let resolve!: (value: ReturnType<typeof packet>) => void
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractTransition')
      .mockImplementation(
        () =>
          new Promise((r) => {
            resolve = r
          }),
      )
    ready()
    fireEvent.click(screen.getByRole('button', { name: '전환 영향 미리보기' }))
    fireEvent.click(screen.getByRole('button', { name: '전환 영향 미리보기' }))
    expect(call).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '미리보기 취소' }))
    resolve(packet())
    await waitFor(() => expect(screen.queryByLabelText('전환 영향 결과')).toBeNull())
    expect(call.mock.calls[0]?.[2]?.aborted).toBe(true)
  })
  it('서버 권한 오류는 네 이전 값 모두 제거하고 입력을 보존한다', async () => {
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractTransition')
      .mockResolvedValueOnce(packet())
      .mockRejectedValueOnce(new Error('현재 권한 확인 필요'))
    ready()
    fireEvent.click(screen.getByRole('button', { name: '전환 영향 미리보기' }))
    await screen.findByLabelText('전환 영향 결과')
    fireEvent.change(screen.getByLabelText('전환 시점 (ISO)'), {
      target: { value: '2026-02-01T00:00:00Z' },
    })
    await screen.findByRole('alert')
    expect(call).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText('전환 영향 결과')).toBeNull()
    expect((screen.getByLabelText('전환 계약 ID') as HTMLInputElement).value).toBe(
      f.change[1]!.contract.entityId,
    )
  })
  it('시점 수정 후 예약 요청도 취소할 수 있고 이전 결과를 되살리지 않는다', async () => {
    const call = vi
      .spyOn(EnterpriseInvestmentWorkflowsApiClient.prototype, 'contractTransition')
      .mockResolvedValue(packet())
    ready()
    fireEvent.click(screen.getByRole('button', { name: '전환 영향 미리보기' }))
    await screen.findByLabelText('전환 영향 결과')
    fireEvent.change(screen.getByLabelText('전환 시점 (ISO)'), {
      target: { value: '2026-02-01T00:00:00Z' },
    })
    fireEvent.click(screen.getByRole('button', { name: '미리보기 취소' }))
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(call).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('전환 영향 결과')).toBeNull()
  })
})
