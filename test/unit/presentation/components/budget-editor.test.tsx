import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BudgetInput } from '@/application/dtos/scenario-input'
import { BudgetEditor } from '@/presentation/components/budget-editor'

const periods = [
  { periodId: 'Y1', label: '1년차', months: '12' },
  { periodId: 'Y2', label: '2년차', months: '12' },
]

function renderEditor(budget?: BudgetInput) {
  const onApply = vi.fn()
  const onCancel = vi.fn()
  render(
    <BudgetEditor
      {...(budget === undefined ? {} : { budget })}
      periods={periods}
      currency="USD"
      onApply={onApply}
      onCancel={onCancel}
    />,
  )
  return { onApply, onCancel }
}

describe('BudgetEditor', () => {
  it('누적 예산을 입력해 적용한다. 자릿수 구분 쉼표는 지운다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onApply } = renderEditor()

    // Act
    await user.type(screen.getByLabelText('누적 예산(USD)'), '40,000')
    await user.click(screen.getByRole('button', { name: '적용' }))

    // Assert
    expect(onApply).toHaveBeenCalledWith({ mode: 'total', currency: 'USD', total: '40000' })
  })

  it('기간별 예산을 입력해 적용한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onApply } = renderEditor()

    // Act
    await user.click(screen.getByRole('radio', { name: '기간별' }))
    await user.type(screen.getByLabelText('1년차 예산(USD)'), '15000')
    await user.type(screen.getByLabelText('2년차 예산(USD)'), '20000.5')
    await user.click(screen.getByRole('button', { name: '적용' }))

    // Assert
    expect(onApply).toHaveBeenCalledWith({
      mode: 'periods',
      currency: 'USD',
      periods: { Y1: '15000', Y2: '20000.5' },
    })
  })

  it('0 이상의 숫자가 아니면 적용하지 않고 입력 칸에 오류를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onApply } = renderEditor()

    // Act
    await user.type(screen.getByLabelText('누적 예산(USD)'), '-5')
    await user.click(screen.getByRole('button', { name: '적용' }))

    // Assert
    expect(onApply).not.toHaveBeenCalled()
    expect(screen.getByLabelText('누적 예산(USD)')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('0 이상의 숫자를 입력한다.')).toBeInTheDocument()
  })

  it('입력한 예산을 보여주고, 예산 삭제를 누르면 예산 없이 적용한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onApply } = renderEditor({
      mode: 'periods',
      currency: 'USD',
      periods: { Y1: '15000', Y2: '20000' },
    })

    // Act
    const first = screen.getByLabelText('1년차 예산(USD)')
    await user.click(screen.getByRole('button', { name: '예산 삭제' }))

    // Assert
    expect(first).toHaveValue('15000')
    expect(onApply).toHaveBeenCalledWith(undefined)
  })

  it('취소를 누르면 적용하지 않고 닫는다', async () => {
    // Arrange
    const { onApply, onCancel } = renderEditor()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '취소' }))

    // Assert
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onApply).not.toHaveBeenCalled()
  })
})
