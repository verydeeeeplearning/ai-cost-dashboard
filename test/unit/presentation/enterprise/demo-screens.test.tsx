import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createDemoOverview, createDemoService } from '@/application/enterprise/demo-screen-data'
import { OverviewScreen } from '@/presentation/enterprise/overview-screen'
import { ServiceScreen } from '@/presentation/enterprise/service-screen'

describe('전사 현황과 업무 상세의 합성 진입', () => {
  it('투자 묶음과 별도 확인 항목의 금액을 구분하고 필터를 복원 가능한 callback으로 전달한다', async () => {
    const user = userEvent.setup(),
      onFilter = vi.fn()
    render(<OverviewScreen dto={createDemoOverview()} onFilterChange={onFilter} />)
    expect(screen.getByText('검토 항목 3건')).toBeInTheDocument()
    const quality = screen.getByRole('row', { name: /B 품질 기준 정의/ })
    expect(quality).toHaveTextContent('해당 없음')
    expect(quality).not.toHaveTextContent('3,000,000')
    await user.type(screen.getByRole('textbox', { name: '안건명으로 검색' }), '품질')
    expect(
      within(screen.getByRole('table', { name: '검토가 필요한 투자 안건' })).getAllByRole('row'),
    ).toHaveLength(2)
    expect(onFilter).toHaveBeenLastCalledWith(expect.objectContaining({ query: '품질' }))
  })
  it('업무 상세는 B 직접 원천과 S 의존을 분리하고 매핑 callback을 호출한다', async () => {
    const user = userEvent.setup(),
      onMapping = vi.fn()
    render(<ServiceScreen dto={createDemoService()} onMapping={onMapping} />)
    expect(screen.getByRole('region', { name: '범위 및 자원 계획' })).toHaveTextContent(
      '5,000,000원',
    )
    expect(screen.getByRole('region', { name: '범위 및 자원 계획' })).toHaveTextContent(
      '3,000,000원',
    )
    await user.click(screen.getByRole('button', { name: '업무 매핑 확인' }))
    expect(onMapping).toHaveBeenCalledWith('support')
    expect(screen.getByText('관측 자료 미입수')).toBeInTheDocument()
  })
  it('고객 업무의 미입수 비용과 공수는 미확인으로 남기고 실제 0을 별도로 표시한다', () => {
    const dto = createDemoService()
    render(
      <ServiceScreen
        dto={{
          ...dto,
          directCash: null,
          sharedCash: { amount: '0', currency: 'KRW' },
          humanHours: null,
          sharedHumanHours: '0',
          linkedCases: [],
        }}
      />,
    )
    const scope = screen.getByRole('region', { name: '범위 및 자원 계획' })
    expect(scope).toHaveTextContent('미확인')
    expect(scope).toHaveTextContent('0원')
    expect(scope).toHaveTextContent('0시간')
    expect(screen.getByText('연결 안건 없음')).toBeInTheDocument()
  })
})
