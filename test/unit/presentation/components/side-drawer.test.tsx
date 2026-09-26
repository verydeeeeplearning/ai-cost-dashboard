import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SideDrawer } from '@/presentation/components/side-drawer'

/** 입력할 때마다 다시 렌더링하며 새 닫기 함수를 전달하는 부모다. */
function TypingParent({ onClose }: { readonly onClose: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <SideDrawer title="창" onClose={() => onClose(text)}>
      <label>
        이름
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
    </SideDrawer>
  )
}

describe('SideDrawer', () => {
  it('열리면 닫기 버튼에 초점을 두고, 닫히면 열기 전에 초점이 있던 요소로 초점을 돌려준다', async () => {
    // Arrange
    function Opener() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            열기
          </button>
          {open ? (
            <SideDrawer title="창" onClose={() => setOpen(false)}>
              <p>내용</p>
            </SideDrawer>
          ) : null}
        </>
      )
    }
    render(<Opener />)
    const user = userEvent.setup()

    // Act
    await user.click(screen.getByRole('button', { name: '열기' }))

    // Assert
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: '열기' })).toHaveFocus()
  })

  it('부모가 다시 렌더링하며 새 닫기 함수를 전달해도 초점을 옮기지 않고, Escape 키는 마지막으로 전달한 함수를 호출한다', async () => {
    // Arrange
    const onClose = vi.fn()
    render(<TypingParent onClose={onClose} />)
    const user = userEvent.setup()
    const input = screen.getByRole('textbox', { name: '이름' })

    // Act
    await user.click(input)
    await user.type(input, '예산')

    // Assert
    expect(input).toHaveFocus()
    expect(input).toHaveValue('예산')
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledWith('예산')
  })
})
