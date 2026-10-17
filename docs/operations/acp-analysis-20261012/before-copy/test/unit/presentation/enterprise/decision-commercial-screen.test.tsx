import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DecisionCommercialScreen } from '@/presentation/enterprise/decision-commercial-screen'
import { DecisionCommercialClient } from '@/app/enterprise/decision-commercial-client'
import { DecisionCommercialApiClient } from '@/infrastructure/api-client/decision-commercial-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { DecisionCommercialPlanView } from '@/application/enterprise/dtos/decision-commercial-plan'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import {
  commercialContribution,
  commercialSensitivity,
} from '@/application/enterprise/use-cases/read-decision-commercial-plan'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
function view(supportMissing = false): DecisionCommercialPlanView {
  const fields = {
    period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    unit: 'effective_completion' as const,
    currency: 'USD',
    demand: '100',
    price: '5',
    priceBasis: 'user_assumption' as const,
    qualityRate: '1',
    includedUnits: '0',
    overagePolicy: 'charge' as const,
    unitLimit: null,
    baseFee: '0',
    discount: '0',
    refund: '0',
    supportCost: supportMissing ? null : '10',
    cost: { amount: '200', complete: true, supportIncluded: false },
    incrementalCost: null,
  }
  const plan = {
    ...scope,
    id: id(2),
    entityId: id(3),
    serviceId: id(4),
    definitionRevisionId: id(5),
    segmentRevisionId: id(6),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: fields.period.start,
    createdBy: id(7),
    recordKind: 'commercial_plan' as const,
    fields,
    syntheticDependency: true,
  }
  const result = evaluateCommercialPlan(fields)
  return {
    scope,
    plan: { revision: plan, currentRevisionId: plan.id, currentGeneration: 1 },
    preview: {
      planRevisionId: plan.id,
      result,
      syntheticDependency: true,
      revenue: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
    },
    contribution: commercialContribution(fields, result),
    syntheticRevenueContribution: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
    sensitivity: commercialSensitivity(fields),
    revenue: null,
    recognitionPolicy: 'service_period',
    syntheticDependency: true,
    feed: {
      allowed: true,
      reasonCode: null,
      choices: [
        { key: 'standard', label: '기본 합성 거래' },
        { key: 'refund', label: '환불 반영 합성 거래' },
      ],
    },
  }
}
afterEach(() => vi.restoreAllMocks())
it('G10과 표에 같은 원통화 가정 값을 표시하고 feed는 선택 버튼으로 저장한다', () => {
  const onRefresh = vi.fn()
  render(<DecisionCommercialScreen view={view()} onRefresh={onRefresh} />)
  expect(screen.getByRole('img', { name: '수요별 가정 기여 그래프' })).toBeInTheDocument()
  expect(screen.getByRole('table', { name: 'G10 정확한 값 · 원통화 유지' })).toHaveTextContent(
    '290 USD',
  )
  expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: '기본 합성 거래 선택·고정' }))
  expect(onRefresh).toHaveBeenCalledWith('standard')
  expect(screen.getByText(/매출 미산정 · 아직 고정한 매출 자료가 없습니다/)).toBeInTheDocument()
  expect(screen.getByText(/청구단위 유효 완료/)).toBeInTheDocument()
  expect(screen.getByText(/가격 기준 사용자 가정/)).toBeInTheDocument()
})
it('지원 원가 미확인은 기여 미산정으로 표시하고 잘못된 확정 그래프를 만들지 않는다', () => {
  render(<DecisionCommercialScreen view={view(true)} />)
  expect(screen.getAllByText(/미산정 · 지원 원가가 확인되지 않았습니다/).length).toBeGreaterThan(0)
  expect(screen.queryByRole('img', { name: '수요별 가정 기여 그래프' })).not.toBeInTheDocument()
})
it('상품 client는 같은 조직의 메뉴와 하나의 본문만 제공하고 고정 상품의 통화를 표시합니다', async () => {
  vi.spyOn(DecisionCommercialApiClient.prototype, 'read').mockResolvedValue(view())
  render(
    <DecisionCommercialClient
      api={new PlatformApiClient({ getToken: async () => 'synthetic' })}
      scope={scope}
      planRevisionId={id(2)}
      identityKey="actor"
      writerEnabled
    />,
  )
  await screen.findByRole('table', { name: 'G10 정확한 값 · 원통화 유지' })
  expect(screen.getAllByRole('main')).toHaveLength(1)
  expect(screen.getByRole('link', { name: '결정 현황' })).toHaveAttribute(
    'href',
    `/enterprise/${scope.organizationId}/decision-home?dataMode=demo`,
  )
  expect(screen.queryByRole('link', { name: '업무·안건' })).toBeNull()
  expect(screen.getByLabelText('고정 비교 기준')).toHaveTextContent('USD')
})
it('큰 기여 금액은 정확한 표를 유지하고 숫자가 합쳐지는 그래프를 만들지 않는다', () => {
  const dto = view()
  render(
    <DecisionCommercialScreen
      view={{
        ...dto,
        sensitivity: dto.sensitivity.map((row, index) => ({
          ...row,
          contribution: { amount: `900719925474099${index}`, currency: 'USD' },
        })),
      }}
    />,
  )
  expect(screen.queryByRole('img', { name: '수요별 가정 기여 그래프' })).not.toBeInTheDocument()
  expect(screen.getByRole('table', { name: 'G10 정확한 값 · 원통화 유지' })).toHaveTextContent(
    '9,007,199,254,740,994 USD',
  )
})
it('현재 권한 재조회가 실패하면 이전 상품·민감도 값을 제거한다', async () => {
  const read = vi
    .spyOn(DecisionCommercialApiClient.prototype, 'read')
    .mockResolvedValueOnce(view())
    .mockRejectedValueOnce(new Error('권한 회수'))
  const api = new PlatformApiClient({ getToken: async () => 'synthetic-session' })
  render(
    <DecisionCommercialClient
      api={api}
      scope={scope}
      planRevisionId={id(2)}
      identityKey="actor1"
      writerEnabled
    />,
  )
  await screen.findByRole('table', { name: 'G10 정확한 값 · 원통화 유지' })
  fireEvent.click(screen.getByRole('button', { name: '현재 권한으로 다시 조회' }))
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  await screen.findByRole('alert')
  expect(
    screen.queryByRole('table', { name: 'G10 정확한 값 · 원통화 유지' }),
  ).not.toBeInTheDocument()
})
it('URL의 현금 수취 기준을 전달하고 기준 전환 때 이전 값을 지운다', async () => {
  const read = vi
    .spyOn(DecisionCommercialApiClient.prototype, 'read')
    .mockResolvedValueOnce({ ...view(), recognitionPolicy: 'cash_received' })
    .mockRejectedValueOnce(new Error('권한 회수'))
  const onRecognitionPolicy = vi.fn(),
    api = new PlatformApiClient({ getToken: async () => 'synthetic-session' })
  render(
    <DecisionCommercialClient
      api={api}
      scope={scope}
      planRevisionId={id(2)}
      identityKey="policy"
      writerEnabled
      initialRecognitionPolicy="cash_received"
      onRecognitionPolicy={onRecognitionPolicy}
    />,
  )
  await screen.findByRole('table', { name: 'G10 정확한 값 · 원통화 유지' })
  expect(read).toHaveBeenCalledWith(
    scope,
    id(2),
    { revenueRevisionId: undefined, recognitionPolicy: 'cash_received' },
    expect.any(AbortSignal),
  )
  fireEvent.change(screen.getByRole('combobox', { name: '매출 인식 기준' }), {
    target: { value: 'service_period' },
  })
  expect(onRecognitionPolicy).toHaveBeenCalledWith('service_period')
  await screen.findByRole('alert')
  expect(
    screen.queryByRole('table', { name: 'G10 정확한 값 · 원통화 유지' }),
  ).not.toBeInTheDocument()
})
it('요청한 매출 기준과 다른 응답은 화면에 표시하지 않는다', async () => {
  vi.spyOn(DecisionCommercialApiClient.prototype, 'read').mockResolvedValueOnce(view())
  const api = new PlatformApiClient({ getToken: async () => 'synthetic-session' })
  render(
    <DecisionCommercialClient
      api={api}
      scope={scope}
      planRevisionId={id(2)}
      identityKey="mismatch"
      writerEnabled
      initialRecognitionPolicy="cash_received"
    />,
  )
  await screen.findByRole('alert')
  expect(
    screen.queryByRole('table', { name: 'G10 정확한 값 · 원통화 유지' }),
  ).not.toBeInTheDocument()
})
