import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PortfolioClient } from '@/app/enterprise/[organizationId]/portfolios/[portfolioId]/portfolio-client'

describe('전사 투자 배분 합성 화면', () => {
  it('기본 조합의 제약과 합성 표시를 제공하고 서버 동작을 비활성화한다', () => {
    render(<PortfolioClient />)
    expect(screen.getByRole('heading', { name: 'AI 투자 배분 검토', level: 1 })).toBeInTheDocument()
    const current = screen.getByRole('region', { name: '현재 선택안 (B + C + S)' })
    expect(current).toHaveTextContent('11,000,000원')
    expect(current).toHaveTextContent('150시간')
    expect(current).toHaveTextContent('품질 자료 확인 필요 · 승인 전')
    expect(screen.getByRole('button', { name: '검토안 고정' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /선택한 항목으로 새 대안 저장/ })).toBeDisabled()
    expect(screen.getByText('서버 저장·승인 기능이 연결되지 않았습니다.')).toBeInTheDocument()
  })

  it('비교안을 불러오면 A·C·S의 계산 결과가 바뀌며 검색은 총액을 바꾸지 않는다', async () => {
    const user = userEvent.setup()
    render(<PortfolioClient />)
    await user.click(screen.getByTestId('enterprise-load-reference'))
    const current = screen.getByRole('region', { name: '현재 선택안 (A + C + S)' })
    expect(current).toHaveTextContent('10,000,000원')
    expect(current).toHaveTextContent('130시간')
    await user.type(screen.getByTestId('enterprise-candidate-search'), '문서 검색')
    const table = screen.getByRole('table', { name: '투자 후보 과제' })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    expect(current).toHaveTextContent('10,000,000원')
    expect(current).toHaveTextContent('130시간')
  })

  it('공유 기반을 해제하면 의존 누락을 표시하며 합산 원천을 중복하지 않는다', async () => {
    const user = userEvent.setup()
    render(<PortfolioClient />)
    await user.click(screen.getByRole('checkbox', { name: 'S 공통 평가 기반 선택' }))
    expect(screen.getByText('필수 공통 기반 S가 선택되지 않았습니다.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '현재 선택안 (B + C)' })).toHaveTextContent(
      '11,000,000원',
    )
  })

  it('근거 탭의 화살표 키 이동과 검색 결과가 없는 상태를 제공한다', async () => {
    const user = userEvent.setup()
    render(<PortfolioClient />)
    screen.getByRole('tab', { name: '원가·계약 근거 (3)' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: '품질 자료 (1)' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: '품질 자료 (1)' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await user.type(screen.getByTestId('enterprise-candidate-search'), '일치하지 않는 후보')
    expect(
      screen.getByText('검색 결과가 없습니다. 검색어를 바꾸거나 지워주세요.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '현재 선택안 (B + C + S)' })).toHaveTextContent(
      '11,000,000원',
    )
  })
})
