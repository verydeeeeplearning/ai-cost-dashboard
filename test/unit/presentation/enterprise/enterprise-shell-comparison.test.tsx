import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'

describe('고정 비교 문맥 표시', () => {
  it('개별 결정 검토의 위치를 안내하고 고객 공간의 미연결 메뉴를 유지합니다', () => {
    render(
      <EnterpriseShell
        tabs={[]}
        activeArea="case"
        statusLabel="결정 검토"
        dto={{
          title: '안건 결정',
          periodLabel: '고정 평가',
          dataMode: 'customer',
          actions: { freeze: { reason: '평가 저장과 선택·승인은 별도입니다.' } },
        }}
        readOnlyComparison={{ currency: 'KRW', costBasis: 'period_cost' }}
      >
        <p>고정 평가 근거</p>
      </EnterpriseShell>,
    )
    expect(screen.getByText(/업무·안건의 개별 결정 검토입니다/)).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: '전사 의사결정 메뉴' })
    expect(within(navigation).queryAllByRole('link')).toHaveLength(0)
    expect(within(navigation).getByRole('button', { name: '투자·승인' })).toBeDisabled()
    expect(screen.queryByRole('link', { name: /ACP Cost Intelligence/ })).toBeNull()
    expect(screen.getByText('평가 저장과 선택·승인은 별도입니다.')).toBeInTheDocument()
  })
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
