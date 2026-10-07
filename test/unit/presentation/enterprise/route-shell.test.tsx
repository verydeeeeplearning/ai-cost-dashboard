import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RouteShellClient } from '@/app/route-shell-client'

const route = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }))

function renderShell() {
  return render(
    <RouteShellClient nav={<nav>기존 메뉴</nav>} bar={<header>기존 문맥</header>} next="다음 단계">
      <section>업무 화면</section>
    </RouteShellClient>,
  )
}

describe('경로별 화면 틀', () => {
  it.each(['/', '/workloads', '/enterprise-other'])(
    '기존 경로 %s의 화면 틀을 유지합니다',
    (pathname) => {
      route.pathname = pathname
      renderShell()
      expect(screen.getByRole('main')).toHaveTextContent('업무 화면')
      expect(screen.getByRole('navigation')).toHaveTextContent('기존 메뉴')
      expect(screen.getByText('다음 단계')).toBeInTheDocument()
    },
  )

  it.each(['/enterprise', '/enterprise/demo/portfolios/q4-review'])(
    '전사 경로 %s에는 기존 메뉴와 main을 중첩하지 않습니다',
    (pathname) => {
      route.pathname = pathname
      renderShell()
      expect(screen.getByText('업무 화면')).toBeInTheDocument()
      expect(screen.queryByRole('main')).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
      expect(screen.queryByText('기존 문맥')).not.toBeInTheDocument()
      expect(screen.queryByText('다음 단계')).not.toBeInTheDocument()
    },
  )
})
