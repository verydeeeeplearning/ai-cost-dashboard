import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ServerProductRevenuePanel } from '@/app/enterprise/server/server-product-revenue-panel'
import { EnterpriseRevenueApiClient } from '@/infrastructure/api-client/enterprise-revenue-api-client'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'

vi.mock('@/presentation/enterprise/presentation-navigation-context', () => ({
  usePresentationNavigation: () => ({ home: '/enterprise/presentation' }),
}))
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const period = {
  start: '2026-09-01T00:00:00+09:00',
  end: '2026-10-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
const plan = {
  id: id(1),
  serviceId: id(2),
  definitionRevisionId: id(3),
  segmentRevisionId: id(4),
  fields: { period },
} as Parameters<typeof ServerProductRevenuePanel>[0]['plan']
const imported = (n: number, state = 'confirmed') => ({
  ...scope,
  ...plan,
  id: id(n),
  state,
  generation: 2,
  sourceRevisionId: id(5),
  mappingRevisionId: id(6),
  completeness: 'complete',
  missingScope: null,
  parserVersion: 'enterprise-revenue-json/1',
  validationHash: 'a'.repeat(64),
  records: [
    {
      transactionKey: '거래1',
      transactionAt: period.start,
      currency: 'KRW',
      gross: '280000',
      discount: '20000',
      refund: n === 9 ? '20000' : '15000',
      recognized: n === 9 ? '240000' : '245000',
      quantity: '1000',
      recognitionPolicy: 'service_period',
      unit: 'effective_completion',
    },
  ],
  errors: [],
})
afterEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
it('기본 주소와 오래된 확정 import 참조에서도 현재 매출 개정의 거래 행을 복원합니다', async () => {
  window.history.replaceState(
    null,
    '',
    '/enterprise/presentation?organizationId=' +
      id(201) +
      '&dataMode=demo&presentationSession=' +
      id(8) +
      '&dataset=enterprise-presentation%2F2026-10-v1&presentationCase=CS-I06&productRevenueImport=' +
      id(7),
  )
  vi.spyOn(EnterpriseObservationRecordApiClient.prototype, 'read').mockResolvedValue({
    revision: {
      recordKind: 'revenue_dataset',
      id: id(10),
      entityId: id(11),
      sourceImportId: id(9),
    },
    generation: 3,
  } as never)
  const read = vi
    .spyOn(EnterpriseRevenueApiClient.prototype, 'readImport')
    .mockImplementation(async (_scope, key) => imported(key === id(9) ? 9 : 7) as never)
  render(
    <ServerProductRevenuePanel
      scope={scope}
      plan={plan}
      initialSourceRevisionId={id(5)}
      mappingRevisionId={id(6)}
      initialImportId={id(7)}
      initialEntityId={id(11)}
    />,
  )
  await waitFor(() => expect(screen.getByLabelText('인식 매출 · 거래 1')).toHaveValue('240000'))
  expect(screen.getByLabelText('거래 환불 · 거래 1')).toHaveValue('20000')
  expect(read.mock.calls.some((c) => c[1] === id(9))).toBe(true)
})
it('현재 확정 자료와 별개로 저장한 미확정 import의 편집 입력을 보존합니다', async () => {
  window.history.replaceState(
    null,
    '',
    '/enterprise/presentation?organizationId=' +
      id(201) +
      '&dataMode=demo&presentationSession=' +
      id(8) +
      '&dataset=enterprise-presentation%2F2026-10-v1&presentationCase=CS-I06&productRevenueImport=' +
      id(7),
  )
  vi.spyOn(EnterpriseObservationRecordApiClient.prototype, 'read').mockResolvedValue({
    revision: {
      recordKind: 'revenue_dataset',
      id: id(10),
      entityId: id(11),
      sourceImportId: id(9),
    },
    generation: 3,
  } as never)
  vi.spyOn(EnterpriseRevenueApiClient.prototype, 'readImport').mockResolvedValue(
    imported(7, 'preview') as never,
  )
  render(
    <ServerProductRevenuePanel
      scope={scope}
      plan={plan}
      initialSourceRevisionId={id(5)}
      mappingRevisionId={id(6)}
      initialImportId={id(7)}
      initialEntityId={id(11)}
    />,
  )
  await waitFor(() => expect(screen.getByLabelText('인식 매출 · 거래 1')).toHaveValue('245000'))
})
