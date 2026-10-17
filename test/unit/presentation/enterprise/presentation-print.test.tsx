import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PresentationHubClient } from '@/app/enterprise/presentation/hub-client'
import type { PresentationHubBootstrap } from '@/application/enterprise/dtos/presentation-hub'

const queryState = vi.hoisted(() => ({ value: 'presentationCase=CS-A01' }))
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(queryState.value),
}))
vi.mock('@/app/enterprise/presentation/case-editor', () => ({
  PresentationCaseEditor: () => <input aria-label="미저장 조건" defaultValue="5000" />,
  presentationEditorHref: () => null,
}))
const bootstrap: PresentationHubBootstrap = {
  organizationId: '00000000-0000-4000-8000-000000000201',
  dataMode: 'demo',
  sessionId: '00000000-0000-4000-8000-000000000202',
  datasetVersion: 'qa-print',
  organizationName: '업무 비용 검토',
  families: [],
  departments: [],
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  queryState.value = 'presentationCase=CS-A01'
})
it('일시적인 원천 연결 실패를 권한 거부로 안내하지 않습니다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request) =>
      String(url).includes('format=csv')
        ? new Response('', { status: 503 })
        : Response.json({
            item: { key: 'CS-A01', title: '공급 비용 비교', conditionSummary: '기준 비용' },
            sections: [],
          }),
    ),
  )
  render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 공급 비용 비교' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('연결')
  expect(alert.textContent).not.toContain('권한')
})
it('현재 report 권한을 거부하면 인쇄를 열지 않고 오류를 설명합니다', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  const fetcher = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
    String(url).includes('format=csv')
      ? new Response('', { status: 403 })
      : Response.json({
          item: { key: 'CS-A01', title: '공급 비용 비교', conditionSummary: '기준 비용' },
          sections: [],
        }),
  )
  vi.stubGlobal('fetch', fetcher)
  render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 공급 비용 비교' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  await screen.findByRole('alert')
  expect(print).not.toHaveBeenCalled()
  expect(fetcher.mock.calls.at(-1)?.[0]).toContain('case=CS-A01&format=csv&action=export-csv')
  expect(fetcher.mock.calls.at(-1)?.[1]).toMatchObject({
    method: 'POST',
    headers: { Authorization: 'Bearer synthetic-session' },
  })
})
it('정상 read/report 확인 응답을 모두 받은 뒤 인쇄를 엽니다', async () => {
  let allow!: (value: Response) => void
  const authorized = new Promise<Response>((resolve) => (allow = resolve))
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request) =>
      String(url).includes('format=csv')
        ? authorized
        : Response.json({
            item: { key: 'CS-A01', title: '공급 비용 비교', conditionSummary: '기준 비용' },
            sections: [],
          }),
    ),
  )
  render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 공급 비용 비교' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  expect(print).not.toHaveBeenCalled()
  allow(new Response('항목,값\n비용,120 USD\n', { status: 200 }))
  await waitFor(() => expect(print).toHaveBeenCalledOnce())
})
it('조회 후 자료가 바뀌면 현재 자료를 표시하고 재확인 전에는 인쇄하지 않습니다', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  let reads = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('format=csv'))
        return new Response('현재 허용된 보고', { status: 200 })
      reads++
      return Response.json({
        item: {
          key: 'CS-A01',
          title: reads === 1 ? '이전 고정 자료' : '현재 권한으로 갱신한 자료',
          conditionSummary: '기준 비용',
        },
        sections: [],
      })
    }),
  )
  render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 이전 고정 자료' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  await screen.findByRole('heading', { name: 'CS-A01 · 현재 권한으로 갱신한 자료' })
  expect(screen.getByRole('alert')).toHaveTextContent(/확인.*다시 인쇄/)
  expect(print).not.toHaveBeenCalled()
})
it('인쇄 확인 중 다른 화면으로 이동하면 늦은 응답으로 인쇄를 열지 않습니다', async () => {
  let allow!: (value: Response) => void
  const authorized = new Promise<Response>((resolve) => (allow = resolve))
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  const fetcher = vi.fn(async (url: string | URL | Request) =>
    String(url).includes('format=csv')
      ? authorized
      : Response.json({
          item: { key: 'CS-A01', title: '공급 비용 비교', conditionSummary: '기준 비용' },
          sections: [],
        }),
  )
  vi.stubGlobal('fetch', fetcher)
  const view = render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 공급 비용 비교' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  view.unmount()
  allow(new Response('현재 허용된 보고', { status: 200 }))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(print).not.toHaveBeenCalled()
})
it('금액과 고정 참조가 같으면 조회 freshness의 생성 시각만 바뀌어도 인쇄할 수 있습니다', async () => {
  let reads = 0
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('format=csv'))
        return new Response('고정 비용,120 USD', { status: 200 })
      reads++
      return Response.json({
        item: { key: 'CS-A01', title: '공급 비용 비교', conditionSummary: '기준 비용' },
        sections: [
          {
            key: 'fixed',
            title: '고정 비용',
            view: 'records',
            status: 200,
            value: {
              result: {
                total: { status: 'calculated', value: { amount: '120', currency: 'USD' } },
              },
              freshness: { generatedAt: String(reads), headChanged: false },
            },
          },
        ],
      })
    }),
  )
  render(<PresentationHubClient bootstrap={bootstrap} />)
  await screen.findByRole('heading', { name: 'CS-A01 · 공급 비용 비교' })
  fireEvent.click(screen.getByRole('button', { name: '인쇄' }))
  await waitFor(() => expect(print).toHaveBeenCalledOnce())
})
it('편집 중에는 미저장 입력을 유지한 채 고정 기준의 인쇄 화면을 새 탭으로 엽니다', async () => {
  queryState.value += '&edit=1'
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        item: {
          key: 'CS-A01',
          title: '공급 비용 비교',
          conditionSummary: '기준 비용',
          href: '/enterprise/presentation?presentationCase=CS-A01',
        },
        sections: [],
      }),
    ),
  )
  render(<PresentationHubClient bootstrap={bootstrap} />)
  const input = await screen.findByLabelText('미저장 조건')
  fireEvent.change(input, { target: { value: '7000' } })
  const link = screen.getByRole('link', { name: '기준 사례 인쇄 화면' })
  expect(link).toHaveAttribute('href', '/enterprise/presentation?presentationCase=CS-A01')
  expect(link).toHaveAttribute('target', '_blank')
  expect(input).toHaveValue('7000')
  expect(screen.queryByRole('button', { name: '인쇄' })).toBeNull()
})
