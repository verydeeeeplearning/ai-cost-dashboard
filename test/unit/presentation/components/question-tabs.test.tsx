import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { DecisionQuestionTypeDto } from '@/application/dtos/decision-summary'
import { QuestionTabs } from '@/presentation/components/question-tabs'

function Harness({
  initial,
  onChange,
}: {
  readonly initial: DecisionQuestionTypeDto
  readonly onChange: (question: DecisionQuestionTypeDto) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <QuestionTabs
      value={value}
      onChange={(question) => {
        setValue(question)
        onChange(question)
      }}
      tabId={(question) => `tab-${question}`}
      panelId="panel"
    />
  )
}

describe('QuestionTabs', () => {
  it('선택한 탭만 Tab 키로 들어가고 패널과 연결한다', () => {
    // Arrange & Act
    render(<Harness initial="savings" onChange={vi.fn()} />)

    // Assert
    const selected = screen.getByRole('tab', { selected: true })
    expect(selected).toHaveTextContent('비용 절감 기회')
    expect(selected).toHaveAttribute('tabindex', '0')
    expect(selected).toHaveAttribute('aria-controls', 'panel')
    expect(screen.getByRole('tab', { name: '필요 예산' })).toHaveAttribute('tabindex', '-1')
  })

  it('화살표 키는 양 끝에서 반대쪽 끝으로 넘어가고 옮긴 탭에 초점을 둔다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial="budget" onChange={onChange} />)
    screen.getByRole('tab', { name: '필요 예산' }).focus()

    // Act
    await user.keyboard('{ArrowLeft}')

    // Assert
    expect(onChange).toHaveBeenLastCalledWith('savings')
    expect(screen.getByRole('tab', { name: '비용 절감 기회' })).toHaveFocus()

    // Act
    await user.keyboard('{ArrowRight}')

    // Assert
    expect(onChange).toHaveBeenLastCalledWith('budget')
    expect(screen.getByRole('tab', { name: '필요 예산' })).toHaveFocus()
  })

  it('Home과 End 키는 처음과 마지막 탭으로 옮기고 다른 키는 무시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial="deployment_mix" onChange={onChange} />)
    screen.getByRole('tab', { name: '배포 방식 선택' }).focus()

    // Act
    await user.keyboard('{End}')
    await user.keyboard('{Home}')
    await user.keyboard('{ArrowDown}')

    // Assert
    expect(onChange.mock.calls).toEqual([['savings'], ['budget']])
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('필요 예산')
  })
})
