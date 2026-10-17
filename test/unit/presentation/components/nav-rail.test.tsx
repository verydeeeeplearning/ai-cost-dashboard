import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NavRail, NextStepLink } from '@/presentation/components/nav-rail'

describe('NavRail', () => {
  it('전사 합성 시연으로 이동할 때 현재 입력과 프로젝트 문맥을 전달하지 않는다', () => {
    const hrefFor = vi.fn((path: string) => `${path}?s=private-input&projectId=private-project`)
    render(<NavRail workflow currentPath="/mix" projectId="private-project" hrefFor={hrefFor} />)
    expect(screen.getByRole('link', { name: '전사 투자·예산 시연' })).toHaveAttribute(
      'href',
      '/enterprise/demo',
    )
    expect(hrefFor).not.toHaveBeenCalledWith('/enterprise/demo')
  })
  it('분석 도구에는 주 메뉴와 다른 경로만 표시하고 추가 기능의 시나리오 문맥을 유지한다', () => {
    render(<NavRail workflow currentPath="/hardware" hrefFor={(path) => `${path}?s=kept`} />)
    expect(screen.queryByText('상세 화면', { exact: true })).toBeNull()
    expect(screen.getByText('분석 도구', { exact: true })).toBeVisible()
    const tools = screen.getByRole('list', { name: '분석 도구' })
    const links = within(tools).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/crossover?s=kept',
      '/hardware?s=kept',
      '/experiments?s=kept',
      '/catalog?s=kept',
      '/report?s=kept',
    ])
    expect(within(tools).queryByRole('link', { name: '의사결정 요약' })).toBeNull()
    expect(within(tools).queryByRole('link', { name: '업무별 조합' })).toBeNull()
    expect(within(tools).queryByRole('link', { name: '모델 성능 비교' })).toBeNull()
    expect(within(tools).getByRole('link', { name: 'GPU 하드웨어 비교' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
  it.each(['/models', '/catalog', '/hardware'])(
    '6개 메뉴에서 %s는 대안 비교 그룹에 속하고 기존 주소와 시나리오 문맥을 유지한다',
    (currentPath) => {
      render(<NavRail workflow currentPath={currentPath} hrefFor={(path) => `${path}?s=kept`} />)
      const menu = screen.getByRole('list', { name: '검토 흐름' })
      expect(within(menu).getAllByRole('listitem')).toHaveLength(6)
      expect(within(menu).getByRole('link', { name: '대안 비교' })).toHaveAttribute(
        'aria-current',
        'page',
      )
      expect(within(menu).getByRole('link', { name: '검토 홈' })).not.toHaveAttribute(
        'aria-current',
      )
      expect(within(menu).getByRole('link', { name: '업무·조건' })).toHaveAttribute(
        'href',
        '/workloads?s=kept',
      )
      expect(screen.getByRole('link', { name: 'GPU 하드웨어 비교' })).toHaveAttribute(
        'href',
        '/hardware?s=kept',
      )
      expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute('href', '/projects')
    },
  )
  it('실적·변경은 선택한 프로젝트의 실적 경로를 사용하고 공개 시나리오 주소를 추가하지 않는다', () => {
    const hrefFor = vi.fn((path: string) => `${path}?s=private-input`)
    render(
      <NavRail
        workflow
        currentPath="/projects/project-one/actuals"
        projectId="project-one"
        hrefFor={hrefFor}
      />,
    )
    const link = screen.getByRole('link', { name: '실적·변경' })
    expect(link).toHaveAttribute('href', '/projects/project-one/actuals')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(hrefFor).not.toHaveBeenCalledWith('/projects')
  })
  it('플랫폼 관리자에게 조직 권한과 별도로 플랫폼 역할 관리 링크를 표시한다', () => {
    render(
      <NavRail
        currentPath="/settings/platform"
        hrefFor={(path) => path}
        management={{
          isSignedIn: true,
          organizations: [],
          currentOrganizationId: null,
          onSelectOrganization: vi.fn(),
          platformRoles: ['platform_admin'],
        }}
      />,
    )
    expect(screen.getByRole('link', { name: '플랫폼 역할 관리' })).toHaveAttribute(
      'href',
      '/settings/platform',
    )
    expect(screen.getByRole('link', { name: '플랫폼 역할 관리' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
  it('가격 발행자에게 관리자 역할 설정 링크를 제공하지 않는다', () => {
    render(
      <NavRail
        currentPath="/catalog"
        hrefFor={(path) => path}
        management={{
          isSignedIn: true,
          organizations: [],
          currentOrganizationId: null,
          onSelectOrganization: vi.fn(),
          platformRoles: ['price_publisher'],
        }}
      />,
    )
    expect(screen.queryByRole('link', { name: '플랫폼 역할 관리' })).not.toBeInTheDocument()
  })
  it('로그인한 사용자에게 저장과 승인 묶음의 프로젝트 링크를 표시한다', () => {
    render(
      <NavRail
        currentPath="/projects"
        hrefFor={(path) => `${path}?s=abc`}
        management={{
          isSignedIn: true,
          organizations: [],
          currentOrganizationId: null,
          onSelectOrganization: vi.fn(),
        }}
      />,
    )
    expect(screen.getByRole('group', { name: '저장과 승인' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '프로젝트' })).toHaveAttribute('href', '/projects')
  })
  it('화면 이동 링크에 시나리오 상태를 붙이고 현재 화면을 aria-current로 표시한다', () => {
    // Act
    render(<NavRail currentPath="/mix" hrefFor={(path) => `${path}?s=abc`} />)

    // Assert
    const nav = screen.getByRole('navigation', { name: '화면' })
    expect(nav).toHaveTextContent('ACP Token Supply Chain Optimizer')
    const links = within(nav).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/?s=abc',
      '/mix?s=abc',
      '/crossover?s=abc',
      '/hardware?s=abc',
      '/models?s=abc',
      '/experiments?s=abc',
      '/catalog?s=abc',
      '/report?s=abc',
      '/enterprise/demo',
    ])
    expect(within(nav).getByRole('link', { name: '검토 보고서' })).toHaveAttribute(
      'href',
      '/report?s=abc',
    )
    expect(within(nav).getByRole('link', { name: 'GPU 하드웨어 비교' })).toHaveAttribute(
      'href',
      '/hardware?s=abc',
    )
    expect(within(nav).getByRole('link', { name: '모델 성능 비교' })).toHaveAttribute(
      'href',
      '/models?s=abc',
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

  it('로그인하지 않으면 관리 묶음 제목 없이 개인정보 처리 안내 링크만 표시한다', () => {
    // Act
    render(
      <NavRail
        currentPath="/"
        hrefFor={(path) => path}
        management={{
          isSignedIn: false,
          organizations: [],
          currentOrganizationId: null,
          onSelectOrganization: vi.fn(),
        }}
      />,
    )

    // Assert
    expect(screen.queryByRole('group', { name: '관리' })).not.toBeInTheDocument()
    expect(screen.queryByText('관리', { exact: true })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '개인정보 처리 안내' })).toHaveAttribute(
      'href',
      '/privacy',
    )
  })

  it('로그인한 사용자에게 관리 묶음과 현재 조직 선택을 표시한다', () => {
    const onSelectOrganization = vi.fn()
    render(
      <NavRail
        currentPath="/account"
        hrefFor={(path) => `${path}?s=abc`}
        management={{
          isSignedIn: true,
          organizations: [
            { id: 'first', name: '첫 조직', permissions: ['membership.manage'] },
            { id: 'second', name: '둘째 조직', permissions: ['project.read'] },
          ],
          currentOrganizationId: 'first',
          onSelectOrganization,
        }}
      />,
    )
    expect(screen.getByRole('group', { name: '관리' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '조직 설정' })).toHaveAttribute(
      'href',
      '/settings/organization',
    )
    expect(screen.getByRole('link', { name: '감사 기록' })).toHaveAttribute(
      'href',
      '/settings/audit',
    )
    expect(screen.getByRole('link', { name: '내 계정' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: '개인정보 처리 안내' })).toHaveAttribute(
      'href',
      '/privacy',
    )
    fireEvent.change(screen.getByRole('combobox', { name: '현재 조직' }), {
      target: { value: 'second' },
    })
    expect(onSelectOrganization).toHaveBeenCalledWith('second')
  })

  it('관리 권한이 없으면 설정 링크를 숨기고, 조직 하나는 이름만 표시한다', () => {
    render(
      <NavRail
        currentPath="/"
        hrefFor={(path) => path}
        management={{
          isSignedIn: true,
          organizations: [{ id: 'only', name: '개인 조직', permissions: ['project.read'] }],
          currentOrganizationId: 'only',
          onSelectOrganization: vi.fn(),
        }}
      />,
    )
    expect(screen.getByText('개인 조직')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: '현재 조직' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '조직 설정' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '감사 기록' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '내 계정' })).toBeInTheDocument()
  })

  it('로그인하지 않은 방문자에게 개인정보 처리 안내만 관리 링크로 표시한다', () => {
    render(
      <NavRail
        currentPath="/"
        hrefFor={(path) => path}
        management={{
          isSignedIn: false,
          organizations: [],
          currentOrganizationId: null,
          onSelectOrganization: vi.fn(),
        }}
      />,
    )
    expect(screen.getByRole('link', { name: '개인정보 처리 안내' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '내 계정' })).not.toBeInTheDocument()
  })
  it('가격 게시 역할이나 현재 조직의 계약 관리 권한이 있으면 가격 관리 링크를 표시한다', () => {
    // Arrange
    const management = {
      isSignedIn: true,
      organizations: [],
      currentOrganizationId: null,
      onSelectOrganization: vi.fn(),
      platformRoles: ['price_publisher'] as const,
    }
    const view = render(
      <NavRail currentPath="/settings/data" hrefFor={(path) => path} management={management} />,
    )
    expect(screen.getByRole('link', { name: '가격 관리' })).toHaveAttribute(
      'href',
      '/settings/data',
    )
    view.rerender(
      <NavRail
        currentPath="/settings/data/change-sets/00000000-0000-4000-8000-000000000601"
        hrefFor={(path) => path}
        management={management}
      />,
    )
    expect(screen.getByRole('link', { name: '가격 관리' })).toHaveAttribute('aria-current', 'page')

    // Act
    view.rerender(
      <NavRail
        currentPath="/"
        hrefFor={(path) => path}
        management={{ ...management, platformRoles: [] }}
      />,
    )

    // Assert
    expect(screen.queryByRole('link', { name: '가격 관리' })).not.toBeInTheDocument()
  })
  it('검토 흐름을 노선으로 표시하고, 현재 단계 앞뒤를 지나온 단계와 남은 단계로 구분한다', () => {
    // Arrange
    render(<NavRail workflow currentPath="/mix" hrefFor={(path) => path} />)

    // Act
    const flow = screen.getByTestId('nav-flow')
    const links = within(screen.getByRole('list', { name: '검토 흐름' })).getAllByRole('link')

    // Assert
    expect(flow).toContainElement(links[0] ?? null)
    expect(links.map((link) => link.getAttribute('data-state'))).toEqual([
      'done',
      'done',
      'done',
      'current',
      'next',
      'next',
    ])
    expect(links[3]).toHaveAttribute('aria-current', 'page')
    // 단계 번호는 노선 표시에만 사용하고, 링크 이름은 기존 메뉴 이름을 유지한다.
    expect(links.map((link) => link.textContent)).toEqual([
      '1검토 홈',
      '2업무·조건',
      '3대안 비교',
      '4비용·개선',
      '5검토·승인',
      '6실적·변경',
    ])
    expect(screen.getByRole('link', { name: '비용·개선' })).toBe(links[3])
  })
  it('검토 흐름 밖의 화면에서는 모든 단계를 남은 단계로 표시한다', () => {
    render(<NavRail workflow currentPath="/privacy" hrefFor={(path) => path} />)
    const links = within(screen.getByRole('list', { name: '검토 흐름' })).getAllByRole('link')
    expect(new Set(links.map((link) => link.getAttribute('data-state')))).toEqual(new Set(['next']))
  })
})

describe('NextStepLink', () => {
  const hrefFor = (path: string) => `${path}?s=kept`

  it('검토 흐름 단계의 화면 끝에 다음 단계 이름과 번호를 표시하고, 시나리오 문맥을 유지한 주소로 연결한다', () => {
    // Act
    render(<NextStepLink currentPath="/workloads" hrefFor={hrefFor} />)

    // Assert
    const link = screen.getByRole('link', { name: '다음 단계: 대안 비교' })
    expect(link).toHaveAttribute('href', '/models?s=kept')
    expect(link).toHaveTextContent('3')
  })

  it('단계에 속한 하위 화면에서도 같은 단계의 다음 단계로 연결한다', () => {
    // Act
    render(<NextStepLink currentPath="/catalog" hrefFor={hrefFor} />)

    // Assert
    expect(screen.getByRole('link', { name: '다음 단계: 비용·개선' })).toHaveAttribute(
      'href',
      '/mix?s=kept',
    )
  })

  it('검토·승인 다음 단계인 실적·변경은 프로젝트 실적 화면으로 연결한다', () => {
    // Act
    render(<NextStepLink currentPath="/report/brief" hrefFor={hrefFor} projectId="p 1" />)

    // Assert
    expect(screen.getByRole('link', { name: '다음 단계: 실적·변경' })).toHaveAttribute(
      'href',
      '/projects/p%201/actuals',
    )
  })

  it('마지막 단계와 검토 흐름 밖의 화면에서는 표시하지 않는다', () => {
    // Act
    const { container: last } = render(<NextStepLink currentPath="/projects" hrefFor={hrefFor} />)
    const { container: outside } = render(
      <NextStepLink currentPath="/settings/data" hrefFor={hrefFor} />,
    )

    // Assert
    expect(last).toBeEmptyDOMElement()
    expect(outside).toBeEmptyDOMElement()
  })
})
