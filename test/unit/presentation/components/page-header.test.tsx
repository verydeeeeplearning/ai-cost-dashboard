import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PageHeader } from '@/presentation/components/page-header'

describe('PageHeader', () => {
  it('화면 제목을 한 줄로 표시하고, 설명은 화면 설명 버튼을 누를 때 표시한다', async () => {
    // Arrange
    render(<PageHeader title="업무별 배포 방식 조합" description="설명 문장이다." />)
    const toggle = screen.getByRole('button', { name: '화면 설명' })

    // Act
    const before = screen.queryByText('설명 문장이다.')
    await userEvent.click(toggle)

    // Assert
    expect(
      screen.getByRole('heading', { level: 1, name: '업무별 배포 방식 조합' }),
    ).toBeInTheDocument()
    expect(before).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('설명 문장이다.')).toBeVisible()
  })

  it('화면 설명을 다시 누르면 설명을 닫는다', async () => {
    // Arrange
    render(<PageHeader title="사용량별 전환 지점" description="설명 문장이다." />)
    const toggle = screen.getByRole('button', { name: '화면 설명' })
    await userEvent.click(toggle)

    // Act
    await userEvent.click(toggle)

    // Assert
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('설명 문장이다.')).not.toBeInTheDocument()
  })
})
