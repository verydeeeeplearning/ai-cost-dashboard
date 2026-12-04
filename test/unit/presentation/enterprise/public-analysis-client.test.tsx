import { act, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import userEvent from '@testing-library/user-event'
import type { ModelsScreenState } from '@/presentation/view-models/models-screen-state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PublicAnalysisClient, publicAnalysisHref } from '@/app/enterprise/public-analysis-client'

const query = vi.hoisted(() => ({
  value: 'tab=catalog&dataMode=demo&source=epoch',
  modelCallback: undefined as ((state: ModelsScreenState) => void) | undefined,
}))
vi.mock('next/navigation', () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          window.addEventListener('public-analysis-query', notify)
          return () => window.removeEventListener('public-analysis-query', notify)
        },
        () => query.value,
      ),
    ),
}))
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
vi.mock('@/presentation/enterprise/enterprise-shell', () => ({
  EnterpriseShell: ({
    children,
    tabs,
    navHrefs,
  }: {
    children: React.ReactNode
    tabs: readonly { label: string; href: string }[]
    navHrefs?: Readonly<Record<string, string>>
  }) => (
    <div>
      <nav>
        {tabs.map((tab) => (
          <a key={tab.label} href={tab.href}>
            {tab.label}
          </a>
        ))}
      </nav>
      <nav aria-label="전사 메뉴 주소">
        {Object.entries(navHrefs ?? {}).map(([area, href]) => (
          <a key={area} href={href}>
            {area}
          </a>
        ))}
      </nav>
      {children}
    </div>
  ),
}))
vi.mock('@/presentation/components/model-performance-screen', () => ({
  ModelPerformanceScreen: ({
    workloadsHref,
    onStateChange,
  }: {
    workloadsHref: string
    onStateChange: (state: ModelsScreenState) => void
  }) => {
    query.modelCallback = onStateChange
    return (
      <>
        <a href={workloadsHref}>공개 조건 확인</a>
        <button
          onClick={() =>
            onStateChange({ settings: { metric: 'gpqa_diamond' }, view: 'chart', sort: 'score' })
          }
        >
          지표 변경
        </button>
      </>
    )
  },
}))
vi.mock('@/presentation/components/hardware-comparison-screen', () => ({
  HardwareComparisonScreen: () => <p>GPU 곡선</p>,
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
describe('Enterprise 공개 분석 진입', () => {
  it('가격 묶음이 미발행이어도 모델 탭은 공개 ECI의 점수와 범위를 비교한다', async () => {
    vi.stubEnv('NEXT_PUBLIC_CATALOG_MODE', 'http')
    const fetcher = vi.fn(async (path: string) => ({
      status: 200,
      json: async () =>
        path === '/api/reference-data/current'
          ? { manifest: null, generation: 0 }
          : { scope: { kind: 'public' }, heads: [] },
    }))
    vi.stubGlobal('fetch', fetcher)
    query.value = 'tab=models&dataMode=demo'
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    const table = await screen.findByRole('table', { name: 'Epoch AI 공개 모델 성능 비교' })
    await userEvent.type(screen.getByRole('searchbox'), 'Claude Fable 5.2,GPT-6.2 Astra')
    expect(within(table).getAllByRole('rowheader')).toHaveLength(2)
    const row = within(table).getByRole('row', { name: /Claude Fable 5.2/ })
    expect(row).toHaveTextContent('172.87')
    expect(row).toHaveTextContent('169.46')
    expect(row).toHaveTextContent('176.52')
    expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/',
    )
    expect(fetcher.mock.calls.every(([path]) => !path.includes('/organizations/'))).toBe(true)
  })

  it('이전 출처 화면의 뒤늦은 상태 기록은 전환 뒤 모델 설정을 덮지 않는다', async () => {
    query.value = 'tab=models&dataMode=demo&source=epoch&hw=retained'
    nextHistory()
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await screen.findByRole('button', { name: '지표 변경' })
    const oldCallback = query.modelCallback!
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '성능 출처' }),
      'artificial-analysis',
    )
    await screen.findByRole('alert')
    act(() =>
      oldCallback({
        settings: { snapshotId: 'epoch-2026-09-30', metric: 'eci' },
        view: 'chart',
        sort: 'score',
      }),
    )
    const current = new URL(window.location.href)
    expect(current.searchParams.get('source')).toBe('artificial-analysis')
    expect(current.searchParams.get('mp')).toBeNull()
    expect(current.searchParams.get('hw')).toBe('retained')
  })
  function nextHistory() {
    const original = window.history.replaceState.bind(window.history)
    original({ __NA: true }, '', `/enterprise/demo/analysis?${query.value}`)
    return vi.spyOn(window.history, 'replaceState').mockImplementation((data, title, url) => {
      original(data, title, url)
      if (data?.__NA) return
      query.value = window.location.search.slice(1)
      window.dispatchEvent(new Event('public-analysis-query'))
    })
  }
  it('Next 내부 상태가 있어도 출처 선택은 공개 자료 상태와 선택 칸을 함께 갱신한다', async () => {
    query.value = 'tab=models&dataMode=demo&source=epoch&mp=old&hw=retained'
    const replace = nextHistory()
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await screen.findByRole('link', { name: '공개 조건 확인' })
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '성능 출처' }),
      'artificial-analysis',
    )
    expect(replace).toHaveBeenLastCalledWith(null, '', expect.any(URL))
    await screen.findByRole('alert')
    expect(screen.getByRole('combobox', { name: '성능 출처' })).toHaveValue('artificial-analysis')
    expect(screen.queryByRole('link', { name: '공개 조건 확인' })).toBeNull()
    expect(new URL(window.location.href).searchParams.get('mp')).toBeNull()
    expect(new URL(window.location.href).searchParams.get('hw')).toBe('retained')
  })
  it('지표 변경은 Next 검색 상태에 반영되어 다음 GPU 탭 링크에도 유지된다', async () => {
    query.value = 'tab=models&dataMode=demo&source=epoch&hw=retained'
    const replace = nextHistory()
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await userEvent.click(await screen.findByRole('button', { name: '지표 변경' }))
    expect(replace).toHaveBeenLastCalledWith(null, '', expect.any(URL))
    const href = new URL(
      screen.getByRole('link', { name: 'GPU 추론' }).getAttribute('href')!,
      window.location.origin,
    )
    expect(JSON.parse(href.searchParams.get('mp')!).settings.metric).toBe('gpqa_diamond')
    expect(href.searchParams.get('hw')).toBe('retained')
  })
  it('조직과 자료 모드·고정 설정을 Enterprise 분석 링크에 유지한다', () => {
    const href = publicAnalysisHref('demo', 'demo', 'source=epoch&mp=locked&hw=curve', 'hardware')
    const url = new URL(href, 'https://example.test')
    expect(url.pathname).toBe('/enterprise/demo/analysis')
    expect(url.searchParams.get('dataMode')).toBe('demo')
    expect(url.searchParams.get('tab')).toBe('hardware')
    expect(url.searchParams.get('mp')).toBe('locked')
    expect(url.searchParams.get('hw')).toBe('curve')
  })
  it('공급 가격 탭이 실제 기준자료 모델·단가 표를 조회하고 고객 API를 호출하지 않는다', async () => {
    const fetcher = vi.fn(async (path: string) => {
      expect(path).toMatch(/^\/api\//)
      return { status: 503, json: async () => null }
    })
    vi.stubGlobal('fetch', fetcher)
    query.value = 'tab=catalog&dataMode=demo'
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await waitFor(() => expect(screen.getAllByRole('table').length).toBeGreaterThan(0))
    const table = screen.getAllByRole('table')[0]!
    expect(screen.getByRole('heading', { name: '공급 가격', level: 2 })).toBeVisible()
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(2)
    expect(table.textContent).toMatch(/GPT|Claude|Gemini|DeepSeek/)
    expect(table.textContent).toMatch(/\$/)
    expect(fetcher.mock.calls.every(([path]) => !String(path).includes('/organizations/'))).toBe(
      true,
    )
    expect(screen.getByRole('link', { name: '모델 성능' }).getAttribute('href')).toContain(
      '/enterprise/demo/analysis?',
    )
  })
  it('데모 공간의 분석 센터는 전사 메뉴 5곳을 데모 화면으로 연결한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 503, json: async () => null })),
    )
    query.value = 'tab=models&dataMode=demo'
    render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await screen.findByRole('link', { name: '공개 조건 확인' })
    const menu = within(screen.getByRole('navigation', { name: '전사 메뉴 주소' }))
    expect(menu.getByRole('link', { name: 'case' })).toHaveAttribute(
      'href',
      '/enterprise/demo/services/support',
    )
    expect(menu.getByRole('link', { name: 'cost' })).toHaveAttribute(
      'href',
      '/enterprise/demo/decision-cases/assist',
    )
    expect(menu.getByRole('link', { name: 'resource' })).toHaveAttribute(
      'href',
      '/enterprise/demo/resources/shared-eval',
    )
    expect(menu.getByRole('link', { name: 'investment' })).toHaveAttribute(
      'href',
      '/enterprise/demo/portfolios/q4-review',
    )
    expect(menu.getByRole('link', { name: 'evidence' })).toHaveAttribute(
      'href',
      '/enterprise/demo/services/support/actuals',
    )
    expect(menu.getByRole('link', { name: 'home' })).toHaveAttribute('href', '/enterprise/demo')
    expect(menu.getByRole('link', { name: 'analysis' }).getAttribute('href')).toContain(
      '/enterprise/demo/analysis?',
    )
  })
  it('고객 자료 모드의 분석 센터는 연결하지 않은 메뉴를 열지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 503, json: async () => null })),
    )
    query.value = 'tab=models&dataMode=customer'
    render(
      <PublicAnalysisClient
        organizationId="123e4567-e89b-42d3-a456-426614174000"
        dataMode="customer"
      />,
    )
    await screen.findByRole('link', { name: '공개 조건 확인' })
    const menu = within(screen.getByRole('navigation', { name: '전사 메뉴 주소' }))
    expect(
      menu
        .getAllByRole('link')
        .map((link) => link.textContent)
        .sort(),
    ).toEqual(['analysis', 'home'])
  })
  it('데모 조직이어도 고객 자료 모드이면 데모 화면으로 연결하지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 503, json: async () => null })),
    )
    query.value = 'tab=models&dataMode=customer'
    render(<PublicAnalysisClient organizationId="demo" dataMode="customer" />)
    await screen.findByRole('link', { name: '공개 조건 확인' })
    const menu = within(screen.getByRole('navigation', { name: '전사 메뉴 주소' }))
    expect(
      menu
        .getAllByRole('link')
        .map((link) => link.textContent)
        .sort(),
    ).toEqual(['analysis', 'home'])
  })
  it('조직·자료 모드 전환 때 새 참고 상태로 조회하고 이전 Main 링크를 사용하지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 503, json: async () => null })),
    )
    query.value = 'tab=models&dataMode=demo'
    const view = render(<PublicAnalysisClient organizationId="demo" dataMode="demo" />)
    await screen.findByRole('link', { name: '공개 조건 확인' })
    expect(screen.getByRole('heading', { name: '모델 성능 비교', level: 2 })).toBeVisible()
    view.rerender(
      <PublicAnalysisClient
        organizationId="123e4567-e89b-42d3-a456-426614174000"
        dataMode="customer"
      />,
    )
    await screen.findByRole('link', { name: '공개 조건 확인' })
    expect(screen.getByRole('link', { name: '공개 조건 확인' }).getAttribute('href')).toContain(
      '/enterprise/123e4567-e89b-42d3-a456-426614174000/analysis?',
    )
    expect(screen.getByRole('link', { name: '공개 조건 확인' }).getAttribute('href')).toContain(
      'dataMode=customer',
    )
  })
})
