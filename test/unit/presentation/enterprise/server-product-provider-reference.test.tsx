import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ServerProductPanel } from '@/app/enterprise/server/server-product-panel'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
import type { ObservationViewDto } from '@/application/enterprise/dtos/observations'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'

vi.mock('@/app/enterprise/server/server-workspace-shell-context', () => ({
  useWorkspaceShellContext: vi.fn(),
}))
vi.mock('@/app/enterprise/server/server-provider-input-panel', () => ({
  ServerProviderInputPanel: () => null,
}))
vi.mock('@/app/enterprise/server/server-product-revenue-panel', () => ({
  ServerProductRevenuePanel: () => null,
}))
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const providerInput = {
  inputId: id(5),
  inputHash: 'a'.repeat(64),
  priceBasis: 'hypothesis' as const,
}
const plan: ObservationViewDto = {
  recordKind: 'commercial_plan',
  sourceMode: 'synthetic',
  generation: 1,
  revision: {
    ...scope,
    recordKind: 'commercial_plan',
    id: id(1),
    entityId: id(2),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'b'.repeat(64),
    createdAt: period.start,
    createdBy: id(101),
    serviceId: id(1001),
    segmentRevisionId: id(3),
    definitionRevisionId: id(4),
    syntheticDependency: true,
    fields: {
      period,
      unit: 'effective_completion',
      currency: 'USD',
      price: '1000',
      demand: '20000',
      priceBasis: 'user_assumption',
      qualityRate: '1',
      includedUnits: '0',
      overagePolicy: 'charge',
      unitLimit: null,
      baseFee: '0',
      discount: '0',
      refund: '0',
      supportCost: null,
      cost: { amount: '68.8', complete: false, supportIncluded: false },
      incrementalCost: null,
      providerInput,
    },
  },
}
// 상품 폼만 검증하며 공통 셸과 다른 패널은 위에서 대체합니다.
const bootstrap = {
  scenario: { tca: scope },
  measurement: { fields: { period, definitionRevisionId: id(4) } },
  serviceId: id(1001),
} as unknown as ServerWorkspaceBootstrap
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  sessionStorage.setItem('enterprise-server-ref:commercialPlan', id(2))
  sessionStorage.setItem('enterprise-server-ref:segmentRevision', id(3))
  vi.spyOn(EnterpriseObservationRecordApiClient.prototype, 'read').mockResolvedValue(plan)
})
afterEach(() => vi.restoreAllMocks())

it('판매가격을 정정해도 공급 원가의 고정 참조와 부분합 상태를 전송합니다', async () => {
  const save = vi
    .spyOn(EnterpriseObservationRecordApiClient.prototype, 'revise')
    .mockResolvedValue(plan)
  render(<ServerProductPanel bootstrap={bootstrap} />)
  await waitFor(() => expect(screen.getByLabelText('상품 원가 가정')).toHaveValue('68.8'))
  fireEvent.change(screen.getByLabelText('완료당 가격 가정'), { target: { value: '1100' } })
  fireEvent.click(screen.getByRole('button', { name: '상품 조건 개정 저장' }))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0]![1].fields).toMatchObject({
    recordKind: 'commercial_plan',
    fields: { price: '1100', cost: { amount: '68.8', complete: false }, providerInput },
  })
})

it('현재 상품 조회가 실패하면 파생 원가와 마지막 유효 값 기억을 함께 제거합니다', async () => {
  render(<ServerProductPanel bootstrap={bootstrap} />)
  const cost = screen.getByLabelText('상품 원가 가정')
  await waitFor(() => expect(cost).toHaveValue('68.8'))
  vi.mocked(EnterpriseObservationRecordApiClient.prototype.read).mockRejectedValue(
    new Error('현재 상품 읽기 권한 없음'),
  )
  fireEvent.click(screen.getByRole('button', { name: '현재 권한으로 상품 다시 조회' }))
  await screen.findByText('현재 상품 읽기 권한 없음')
  expect(cost).toHaveValue('')
  fireEvent.blur(cost)
  expect(cost).toHaveValue('')
  expect(screen.getByLabelText('합성 범위의 완전 원가 가정 확인')).not.toBeChecked()
})
