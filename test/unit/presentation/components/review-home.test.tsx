import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReviewHome } from '@/presentation/components/review-home'

describe('검토 홈의 시작 전 상태', () => {
  it('비용 카드를 만들지 않고 신규·계속·고정 결과 선택과 별도 예시 진입을 제공한다', async () => {
    const start = vi.fn(async () => {})
    render(<ReviewHome hasDraft onStartNew={start} />)
    expect(screen.queryByText(/\$0|100%|절감액/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '업무·조건에서 계속 검토' })).toHaveAttribute(
      'href',
      '/workloads',
    )
    expect(screen.getByRole('link', { name: '저장 결과 승인 검토' })).toHaveAttribute(
      'href',
      '/projects',
    )
    expect(screen.getByRole('link', { name: '예시 보기' })).toHaveAttribute('target', '_blank')
    fireEvent.click(screen.getByRole('button', { name: '새 검토 시작' }))
    await waitFor(() => expect(start).toHaveBeenCalledOnce())
  })
  it('새 검토 자료 조회 실패는 시작 성공으로 바꾸지 않고 현재 초안을 유지할 수 있게 알린다', async () => {
    render(
      <ReviewHome
        hasDraft={false}
        onStartNew={async () => {
          throw new Error('조회 실패')
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '새 검토 시작' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('현재 입력을 유지한다')
  })
  it('시작 화면은 검토 순서 3단계와 시작·재검토·승인 검토·예시 진입을 한 영역에 모은다', () => {
    // Arrange
    render(<ReviewHome hasDraft={false} onStartNew={vi.fn(async () => {})} />)

    // Act
    const start = screen.getByTestId('review-start')

    // Assert
    const steps = within(start).getByRole('list', { name: '검토 순서' })
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3)
    expect(within(start).getByRole('button', { name: '새 검토 시작' })).toBeEnabled()
    expect(within(start).getByRole('link', { name: '기존안 재검토' })).toHaveAttribute(
      'href',
      '/projects',
    )
    expect(within(start).getByRole('link', { name: '예시 보기' })).toHaveAttribute(
      'href',
      '/?example=1',
    )
  })
  it('작성 중인 초안이 없으면, 표시하지 않는 계속 검토 버튼을 안내하지 않는다', () => {
    // Arrange
    const { rerender } = render(<ReviewHome hasDraft={false} onStartNew={vi.fn(async () => {})} />)

    // Assert
    expect(screen.getByTestId('review-start')).not.toHaveTextContent('계속 검토를 선택한다')

    // Act
    rerender(<ReviewHome hasDraft onStartNew={vi.fn(async () => {})} />)

    // Assert
    expect(screen.getByTestId('review-start')).toHaveTextContent(
      '업무·조건에서 계속 검토를 선택한다',
    )
  })
})
