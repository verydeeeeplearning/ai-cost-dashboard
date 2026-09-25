import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppNav } from '@/presentation/components/app-nav'
import { PageHeader } from '@/presentation/components/page-header'

describe('AppNav', () => {
  it('화면 이동 링크를 표시하고 현재 화면을 aria-current로 표시한다', () => {
    // Act
    render(
      <AppNav
        items={[
          { href: '/?s=abc', label: '의사결정 요약', current: false },
          { href: '/mix?s=abc', label: '업무별 조합', current: true },
        ]}
      />,
    )

    // Assert
    const nav = screen.getByRole('navigation', { name: '화면' })
    expect(nav).toHaveTextContent('AI 비용 의사결정 대시보드')
    expect(screen.getByRole('link', { name: '업무별 조합' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: '의사결정 요약' })).toHaveAttribute('href', '/?s=abc')
    expect(screen.getByRole('link', { name: '의사결정 요약' })).not.toHaveAttribute('aria-current')
  })
})

describe('PageHeader', () => {
  it('화면 제목과 설명을 표시한다', () => {
    // Act
    render(<PageHeader title="업무별 배포 방식 조합" description="설명 문장이다." />)

    // Assert
    expect(
      screen.getByRole('heading', { level: 1, name: '업무별 배포 방식 조합' }),
    ).toBeInTheDocument()
    expect(screen.getByText('설명 문장이다.')).toBeInTheDocument()
  })
})
