import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NavRail } from '@/presentation/components/nav-rail'

describe('NavRail', () => {
  it('화면 이동 링크에 시나리오 상태를 붙이고 현재 화면을 aria-current로 표시한다', () => {
    // Act
    render(<NavRail currentPath="/mix" hrefFor={(path) => `${path}?s=abc`} />)

    // Assert
    const nav = screen.getByRole('navigation', { name: '화면' })
    expect(nav).toHaveTextContent('AI 비용 의사결정 대시보드')
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/?s=abc',
      '/mix?s=abc',
      '/crossover?s=abc',
      '/experiments?s=abc',
      '/catalog?s=abc',
      '/report?s=abc',
    ])
    expect(within(nav).getByRole('link', { name: '검토 보고서' })).toHaveAttribute(
      'href',
      '/report?s=abc',
    )
    expect(within(nav).getByRole('link', { name: '모델·가격 목록' })).toHaveAttribute(
      'href',
      '/catalog?s=abc',
    )
    expect(within(nav).getByRole('link', { name: '비용 절감 실험' })).toHaveAttribute(
      'href',
      '/experiments?s=abc',
    )
    expect(within(nav).getByRole('link', { name: '업무별 조합' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: '의사결정 요약' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('시나리오 상태가 없으면 화면 경로로만 이동한다', () => {
    // Act
    render(<NavRail currentPath="/" hrefFor={(path) => path} />)

    // Assert
    expect(screen.getByRole('link', { name: '의사결정 요약' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '의사결정 요약' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})
