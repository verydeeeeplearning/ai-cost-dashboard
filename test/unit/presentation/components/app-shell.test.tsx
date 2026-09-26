import { render, screen } from '@testing-library/react'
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
})
