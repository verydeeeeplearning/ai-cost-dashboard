import { render, screen, within } from '@testing-library/react'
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
  it('창 밖 초점에서 Shift+Tab을 누르면, 창의 마지막 요소로 초점을 옮긴다', async () => {
    render(
      <>
        <button type="button">배경</button>
        <SideDrawer title="창" onClose={vi.fn()}>
          <button type="button">마지막</button>
        </SideDrawer>
      </>,
    )
    screen.getByRole('button', { name: '배경' }).focus()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: '마지막' })).toHaveFocus()
  })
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

  it('창 안에서 Tab과 Shift+Tab으로 이동하면 초점이 창 밖으로 나가지 않고 처음과 끝을 오간다', async () => {
    // Arrange
    render(
      <>
        <button type="button">창 뒤의 버튼</button>
        <SideDrawer title="창" onClose={() => undefined}>
          <input aria-label="이름" />
          <button type="button">저장</button>
        </SideDrawer>
      </>,
    )
    const user = userEvent.setup()
    const close = screen.getByRole('button', { name: '닫기' })
    const last = screen.getByRole('button', { name: '저장' })
    expect(close).toHaveFocus()

    // Act & Assert: 처음에서 Shift+Tab을 누르면 마지막 요소로 이동한다.
    await user.tab({ shift: true })
    expect(last).toHaveFocus()

    // Act & Assert: 마지막에서 Tab을 누르면 처음 요소로 이동한다.
    await user.tab()
    expect(close).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('textbox', { name: '이름' })).toHaveFocus()
  })

  it('초점이 창 밖에 있을 때 Tab을 누르면 창의 처음 요소로 초점을 옮긴다', async () => {
    // Arrange: 예를 들어 화면 낭독기나 마우스로 창 뒤의 요소에 초점을 둔 경우다.
    render(
      <>
        <button type="button">창 뒤의 버튼</button>
        <SideDrawer title="창" onClose={() => undefined}>
          <button type="button">저장</button>
        </SideDrawer>
      </>,
    )
    const user = userEvent.setup()
    screen.getByRole('button', { name: '창 뒤의 버튼' }).focus()

    // Act
    await user.tab()

    // Assert
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus()
  })

  it('초점이 창 밖에 있고 문서 순서의 다음 초점 요소도 창 밖이면, Tab을 누를 때 창의 처음 요소로 초점을 옮긴다', async () => {
    // Arrange: 창 뒤의 버튼 다음에 창 밖의 버튼이 하나 더 있으므로, 브라우저 기본 동작으로는 창에 도달하지 않는다.
    render(
      <>
        <button type="button">창 뒤의 버튼</button>
        <button type="button">창 뒤의 다음 버튼</button>
        <SideDrawer title="창" onClose={() => undefined}>
          <button type="button">저장</button>
        </SideDrawer>
      </>,
    )
    const user = userEvent.setup()
    screen.getByRole('button', { name: '창 뒤의 버튼' }).focus()

    // Act
    await user.tab()

    // Assert
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus()
  })

  it('초점이 창의 마지막 초점 요소 뒤에 있는 제목(tabIndex -1)에 있으면, Tab을 누를 때 창의 처음 요소로 초점을 옮긴다', async () => {
    // Arrange: 예를 들어 마지막 저장 항목을 삭제한 뒤 초점을 목록 제목으로 옮긴 경우다.
    render(
      <>
        <button type="button">창 뒤의 버튼</button>
        <SideDrawer title="창" onClose={() => undefined}>
          <button type="button">저장</button>
          <h3 tabIndex={-1}>저장한 시나리오</h3>
        </SideDrawer>
      </>,
    )
    const user = userEvent.setup()
    screen.getByRole('heading', { name: '저장한 시나리오' }).focus()

    // Act
    await user.tab()

    // Assert
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus()
  })

  it('초점이 창의 처음 초점 요소 앞에 있는 제목(tabIndex -1)에 있으면, Shift+Tab을 누를 때 창의 마지막 요소로 초점을 옮긴다', async () => {
    // Arrange
    render(
      <>
        <button type="button">창 뒤의 버튼</button>
        <SideDrawer title="창" onClose={() => undefined}>
          <button type="button">저장</button>
        </SideDrawer>
      </>,
    )
    const user = userEvent.setup()
    const title = screen.getByRole('heading', { name: '창' })
    title.tabIndex = -1
    title.focus()

    // Act
    await user.tab({ shift: true })

    // Assert
    expect(screen.getByRole('button', { name: '저장' })).toHaveFocus()
  })

  it('창 두 개를 연 뒤 어느 순서로 닫아도, 모든 창을 닫을 때까지 배경 스크롤을 막고 마지막에 이전 상태로 돌려준다', () => {
    // Arrange
    function Pair({ first, second }: { readonly first: boolean; readonly second: boolean }) {
      return (
        <>
          {first ? (
            <SideDrawer title="첫 창" onClose={() => undefined}>
              <p>내용</p>
            </SideDrawer>
          ) : null}
          {second ? (
            <SideDrawer title="둘째 창" onClose={() => undefined}>
              <p>내용</p>
            </SideDrawer>
          ) : null}
        </>
      )
    }
    document.body.style.overflow = 'auto'
    const view = render(<Pair first second />)

    // Act: 먼저 연 창을 먼저 닫는다.
    view.rerender(<Pair first={false} second />)

    // Assert
    expect(document.body.style.overflow).toBe('hidden')

    // Act
    view.rerender(<Pair first={false} second={false} />)

    // Assert
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })

  it('창을 연 동안 배경 스크롤을 막고, 닫으면 이전 상태로 돌려준다', async () => {
    // Arrange
    function Opener() {
      const [open, setOpen] = useState(true)
      return open ? (
        <SideDrawer title="창" onClose={() => setOpen(false)}>
          <p>내용</p>
        </SideDrawer>
      ) : null
    }
    document.body.style.overflow = 'auto'
    render(<Opener />)

    // Assert
    expect(document.body.style.overflow).toBe('hidden')

    // Act
    await userEvent.keyboard('{Escape}')

    // Assert
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })

  it('창은 문서 본문에 직접 렌더링하고, 창의 머리글은 페이지의 banner 랜드마크가 아니다', () => {
    // Act
    render(
      <header aria-label="문맥 막대">
        <SideDrawer title="창" onClose={() => undefined}>
          <p>내용</p>
        </SideDrawer>
      </header>,
    )

    // Assert
    const dialog = screen.getByRole('dialog', { name: '창' })
    expect(dialog.closest('header')).toBeNull()
    expect(within(dialog).queryByRole('banner')).toBeNull()
  })
})
