import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'

describe('고정 비교 문맥 표시', () => {
  it.each([
    ['cash', '현금 지출'],
    ['period_cost', '기간 원가'],
    ['multiple', '비용 기준별 비교 · 합산하지 않음'],
  ] as const)('%s 기준과 확인한 통화를 표시합니다', (costBasis, label) => {
    render(
      <EnterpriseShell
        tabs={[]}
        dto={{
          title: '고정 비교',
          periodLabel: '합성 시연',
          dataMode: 'demo',
          actions: { freeze: { reason: '고정 조회 시험입니다.' } },
        }}
        readOnlyComparison={{ currency: 'KRW', costBasis }}
      >
        <p>고정 평가</p>
      </EnterpriseShell>,
    )
    const context = screen.getByLabelText('고정 비교 기준')
    expect(within(context).getByText(label)).toBeInTheDocument()
    expect(within(context).getByText('KRW')).toBeInTheDocument()
    expect(screen.queryByText('통화 미확인')).toBeNull()
    expect(screen.queryByRole('combobox', { name: '비용 기준' })).toBeNull()
  })
})
