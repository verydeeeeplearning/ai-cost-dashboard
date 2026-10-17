import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'

describe('Enterprise 공개 분석 진입점', () => {
  it('허용된 분석 주소를 연결하고 고객의 미연결 승인 메뉴는 유지합니다', () => {
    const href = '/enterprise/00000000-0000-4000-8000-000000000201/analysis?dataMode=customer'
    render(
      <EnterpriseShell
        activeArea="analysis"
        tabs={[]}
        dto={{
          title: '분석 센터',
          periodLabel: '공개 자료',
          dataMode: 'customer',
          actions: { freeze: { reason: '공개 출처를 비교합니다.' } },
        }}
        navHrefs={{ analysis: href }}
        readOnlyComparison={{ currency: 'USD', costBasis: 'multiple' }}
      >
        <p>가격과 성능</p>
      </EnterpriseShell>,
    )
    const nav = screen.getByRole('navigation', { name: '전사 의사결정 메뉴' })
    expect(within(nav).getByRole('link', { name: '분석 센터' })).toHaveAttribute('href', href)
    expect(within(nav).getByRole('button', { name: '투자·승인' })).toBeDisabled()
    expect(screen.queryByText('합성 시연 데이터')).toBeNull()
    expect(screen.queryByText(/실제 고객 계약/)).toBeNull()
  })

  it('반복 배지 없이 자료 근거에서 예시 입력의 성격을 확인합니다', async () => {
    render(
      <EnterpriseShell
        tabs={[]}
        dto={{
          title: '업무 검토',
          periodLabel: '고정 평가',
          dataMode: 'demo',
          actions: { freeze: { reason: '선택과 승인은 별개입니다.' } },
        }}
      >
        <p>비용 근거</p>
      </EnterpriseShell>,
    )
    expect(screen.queryByText('합성 시연 데이터')).toBeNull()
    await userEvent.click(screen.getByText('자료 근거'))
    expect(screen.getByText(/예시 입력이며 실제 고객 계약/)).toBeVisible()
    expect(screen.getByText('선택과 승인은 별개입니다.')).toBeInTheDocument()
  })
})
