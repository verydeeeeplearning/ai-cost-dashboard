import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ResultDocument3 } from '@/application/tca/documents'
import { SharedResourceAllocationDetail } from '@/presentation/enterprise/shared-resource-allocation-detail'
const cost = (amount: string): ResultDocument3['result']['total'] => ({
  status: 'calculated',
  value: { amount, currency: 'KRW' },
})
const source = '00000000-0000-4000-8000-000000000801'
const allocation = '00000000-0000-4000-8000-000000000802'
describe('서버 공유 원천·배부·미배분의 별도 표시', () => {
  it('원천 300만·배부 180/90만·미배분30만을 별도로 표시하며 절감과 SLO를 주장하지 않는다', () => {
    render(
      <SharedResourceAllocationDetail
        sourceRevisionId={source}
        allocationRevisionId={allocation}
        original={cost('3000000')}
        unallocated={cost('300000')}
        rows={[
          { serviceRevisionId: 'B', cost: cost('1800000') },
          { serviceRevisionId: 'C', cost: cost('900000') },
        ]}
        capacityStatus="unknown"
      />,
    )
    expect(screen.getByTestId('shared-resource-original')).toHaveTextContent('3,000,000 KRW')
    expect(screen.getByTestId('shared-resource-unallocated')).toHaveTextContent('300,000 KRW')
    const table = screen.getByRole('table', { name: '서버 고정 공유 원천 배부' })
    expect(table).toHaveTextContent('1,800,000 KRW')
    expect(table).toHaveTextContent('900,000 KRW')
    expect(screen.queryByText(/5,700,000/)).not.toBeInTheDocument()
    expect(screen.getByText(/실현 절감 주장 불가/)).toBeInTheDocument()
    expect(screen.getByText(/기술 SLO 검증 미완료/)).toBeInTheDocument()
  })
  it('원천 미입수와 확인 부분을 보존하고 배부 미산정을 0으로 바꾸지 않는다', () => {
    const unknown: ResultDocument3['result']['total'] = {
      status: 'unknown',
      reasonCode: 'SOURCE_NOT_MEASURED',
      missingFields: ['cost'],
    }
    render(
      <SharedResourceAllocationDetail
        sourceRevisionId={source}
        allocationRevisionId={allocation}
        original={{ ...unknown, knownPartial: { amount: '300', currency: 'KRW' } }}
        unallocated={unknown}
        rows={[{ serviceRevisionId: 'B', cost: unknown }]}
        capacityStatus="unknown"
      />,
    )
    expect(screen.getByTestId('shared-resource-original')).toHaveTextContent(
      '미산정 · SOURCE_NOT_MEASURED · 확인 부분 300 KRW',
    )
    expect(screen.getByRole('table', { name: '서버 고정 공유 원천 배부' })).toHaveTextContent(
      '미산정',
    )
    expect(screen.queryByText(/^0 KRW$/)).not.toBeInTheDocument()
  })
})
