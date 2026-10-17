import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DecisionHeaderTools } from '@/app/enterprise/decision-header-tools'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionHomeFixture } from '../../../support/decision-home-screen'

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })

describe('ACP 알림의 실제 조회와 권한 교체', () => {
  it('열 때만 GET으로 조회하고 권한 내 작업과 부분 조회 범위를 표시합니다', async () => {
    const home = decisionHomeFixture()
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => json(home))
    const api = new PlatformApiClient({ getToken: async () => 'fixture', fetcher })
    render(<DecisionHeaderTools api={api} scope={home.context} identityKey="viewer" screen="D02" />)
    expect(fetcher).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^알림$/ }))
    expect(await screen.findByText('청구 정정 확인')).toBeInTheDocument()
    const scopeMessage = screen.getByText(/읽지 않은 알림 수가 아닙니다/)
    expect(scopeMessage).toHaveTextContent('권한 내 작업의 현재 조회 페이지입니다.')
    expect(scopeMessage).toHaveTextContent('전체 작업은 결정 현황에서 확인합니다.')
    expect(scopeMessage).not.toHaveTextContent('합성 시연')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' })
  })
  it('권한 문맥 교체 뒤 늦게 도착한 이전 작업을 표시하지 않습니다', async () => {
    const home = decisionHomeFixture()
    let finish: (value: Response) => void = () => {}
    const fetcher = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce(json({ code: 'FORBIDDEN' }, 403))
    const api = new PlatformApiClient({ getToken: async () => 'fixture', fetcher })
    const view = render(
      <DecisionHeaderTools api={api} scope={home.context} identityKey="before" screen="D02" />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^알림$/ }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
    view.rerender(
      <DecisionHeaderTools api={api} scope={home.context} identityKey="after" screen="D02" />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^알림$/ }))
    expect(
      await screen.findByText('현재 조직·작업의 조회 권한을 확인해야 합니다.'),
    ).toBeInTheDocument()
    finish(json(home))
    await waitFor(() => expect(screen.queryByText('청구 정정 확인')).toBeNull())
    expect(screen.queryByText('현재 조회 범위에서 확인할 알림이 없습니다.')).toBeNull()
  })
})
