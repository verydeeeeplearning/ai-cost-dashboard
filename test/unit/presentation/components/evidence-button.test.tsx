import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EvidenceButton } from '@/presentation/components/evidence-button'
import { COPY } from '@/presentation/copy'

describe('EvidenceButton', () => {
  it('보이는 표기는 모든 화면에서 같고, 버튼 이름은 무엇의 근거인지 밝힌다', () => {
    // Arrange
    render(<EvidenceButton label="1년차 선택 조합 비용 근거 보기" onClick={vi.fn()} />)

    // Act
    const button = screen.getByRole('button', { name: '1년차 선택 조합 비용 근거 보기' })

    // Assert
    expect(button).toHaveTextContent(COPY.evidence.open)
    expect(button).toHaveAttribute('type', 'button')
  })

  it('한 카드에 근거 버튼이 여럿이면 구분하는 표기를 쓸 수 있다', () => {
    // Arrange
    render(
      <EvidenceButton label="기준안 합계 근거 보기" text="기준안 합계 근거" onClick={vi.fn()} />,
    )

    // Act
    const button = screen.getByRole('button', { name: '기준안 합계 근거 보기' })

    // Assert
    expect(button).toHaveTextContent('기준안 합계 근거')
  })

  it('누르면 근거 보기를 요청한다', async () => {
    // Arrange
    const onClick = vi.fn()
    render(<EvidenceButton label="필요 예산 근거 보기" onClick={onClick} />)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '필요 예산 근거 보기' }))

    // Assert
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('배치용 클래스를 기본 모양에 더한다', () => {
    // Arrange
    render(<EvidenceButton label="근거 보기" onClick={vi.fn()} className="slot" />)

    // Act
    const button = screen.getByRole('button', { name: '근거 보기' })

    // Assert
    expect(button.className).toContain('slot')
    expect(button.className.split(' ').length).toBeGreaterThan(1)
  })
})
