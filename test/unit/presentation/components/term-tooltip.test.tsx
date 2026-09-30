import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { TermTooltip } from '@/presentation/components/term-tooltip'

describe('TermTooltip', () => {
  it('용어에 초점을 주면 설명을 표시하고, Escape 키로 닫는다', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<TermTooltip term="neocloud" />)
    const button = screen.getByRole('button', { name: 'NeoCloud' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // Act
    await user.tab()

    // Assert
    expect(button).toHaveFocus()
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('GPU 임대를 주력으로 하는 클라우드 공급업체')
    expect(button).toHaveAttribute('aria-describedby', tooltip.id)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('마우스를 올리면 설명을 표시하고, 벗어나면 닫는다', async () => {
    // Arrange
    const user = userEvent.setup()
    render(<TermTooltip term="balanced" />)

    // Act and Assert
    await user.hover(screen.getByRole('button', { name: 'Balanced' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('중간 품질 등급')
    await user.unhover(screen.getByRole('button', { name: 'Balanced' }))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
