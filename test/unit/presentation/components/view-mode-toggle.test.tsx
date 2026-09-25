import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ViewModeToggle } from '@/presentation/components/view-mode-toggle'

describe('ViewModeToggle', () => {
  it('현재 보기를 aria-pressed로 표시하고 다른 보기를 선택하면 전달한다', async () => {
    // Arrange
    const onChange = vi.fn()
    render(<ViewModeToggle value="review" onChange={onChange} />)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '발표 보기' }))

    // Assert
    expect(screen.getByRole('button', { name: '검토 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '발표 보기' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(onChange).toHaveBeenCalledWith('presentation')
  })
})
