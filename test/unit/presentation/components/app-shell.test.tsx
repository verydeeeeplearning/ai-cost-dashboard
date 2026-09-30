import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AppShell } from '@/presentation/components/app-shell'

describe('AppShell', () => {
  it('이동 막대, 문맥 막대, 본문을 한 틀에 배치하고 본문은 main 영역에 둔다', () => {
    // Act
    render(
      <AppShell nav={<nav aria-label="화면">이동</nav>} bar={<header aria-label="시나리오 정보" />}>
        <p>본문</p>
      </AppShell>,
    )

    // Assert
    expect(screen.getByRole('navigation', { name: '화면' })).toBeInTheDocument()
    expect(screen.getByRole('banner', { name: '시나리오 정보' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('본문')
  })

  it('첫 Tab 초점은 본문으로 이동 링크이고, 링크는 main 영역을 가리킨다', async () => {
    // Arrange
    const user = userEvent.setup()
    render(
      <AppShell
        nav={
          <nav aria-label="화면">
            <a href="/mix">업무별 조합</a>
          </nav>
        }
        bar={<header aria-label="시나리오 정보" />}
      >
        <button type="button">화면 설명</button>
      </AppShell>,
    )

    // Act
    await user.tab()

    // Assert
    const skip = screen.getByRole('link', { name: '본문으로 이동' })
    expect(skip).toHaveFocus()
    const main = screen.getByRole('main')
    expect(skip).toHaveAttribute('href', `#${main.id}`)
    expect(main).toHaveAttribute('tabindex', '-1')
  })
})
