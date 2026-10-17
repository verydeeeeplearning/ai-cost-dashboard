import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerTcaLineagePanel } from '@/app/enterprise/server/server-tca-lineage-panel'
import {
  EnterpriseTcaLineageApiClient,
  type TcaLineageSnapshot,
} from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import {
  lineageView,
  lineageLedger,
  lineageEvidence,
  lineageBinding,
  lineageRestricted,
} from '../../../support/enterprise-ui-lineage'
const snapshot: TcaLineageSnapshot = { view: lineageView, ledger: lineageLedger, allocation: null }
const props = {
  scope: { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode },
  initialRunId: lineageView.runId,
  api: new PlatformApiClient({ getToken: async () => 'synthetic' }),
}
async function start() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
  await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
  return user
}
function mocks() {
  const read = vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockResolvedValue(snapshot)
  const evidence = vi
    .spyOn(EnterpriseTcaLineageApiClient.prototype, 'readEvidence')
    .mockResolvedValue({ snapshot, binding: lineageBinding, evidence: lineageEvidence })
  return { read, evidence }
}
beforeEach(() => sessionStorage.clear())
describe('금액→고정 비용 근거 drawer', () => {
  it.each(['available', 'restricted'] as const)(
    '권한 조회 중 창을 닫아도 현재 %s 응답을 확인한 뒤 표시와 초점을 복구한다',
    async (access) => {
      const api = mocks(),
        onProjection = vi.fn()
      render(<ServerTcaLineagePanel {...props} onProjection={onProjection} />)
      const user = await start()
      let finish!: (value: TcaLineageSnapshot) => void
      api.read.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      onProjection.mockClear()
      await user.click(screen.getByRole('button', { name: /^총비용 근거 ·/ }))
      await user.click(screen.getByRole('button', { name: '고정 근거 닫기' }))
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(onProjection).toHaveBeenLastCalledWith(null)
      const response =
        access === 'available'
          ? snapshot
          : { view: lineageRestricted, ledger: null, allocation: null }
      await act(async () => finish(response))
      await waitFor(() => expect(onProjection).toHaveBeenLastCalledWith(response.view))
      if (access === 'available') {
        await waitFor(() =>
          expect(screen.getByRole('button', { name: /^총비용 근거 ·/ })).toHaveFocus(),
        )
      } else {
        expect(screen.queryByRole('table')).not.toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus())
      }
    },
  )
  it('선택 행의 금액·담당·포함·정책을 보여주고 닫기 action은 같은 금액 버튼으로 복귀한다', async () => {
    mocks()
    render(<ServerTcaLineagePanel {...props} />)
    const user = await start()
    const button = screen.getByRole('button', { name: /금액 근거 · synthetic-shared-resource/ })
    await user.click(button)
    const dialog = await screen.findByRole('dialog', { name: '비용 행 고정 근거' })
    await waitFor(() =>
      expect(
        within(dialog).getByRole('heading', { name: '비용 행 고정 근거', level: 3 }),
      ).toHaveFocus(),
    )
    expect(dialog).toHaveTextContent('synthetic-owner')
    expect(dialog).toHaveTextContent('포함 관계 separate')
    expect(dialog).toHaveTextContent('3,000,000 KRW')
    await user.click(screen.getByRole('button', { name: '고정 근거 닫기' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /금액 근거 · synthetic-shared-resource/ }),
      ).toHaveFocus(),
    )
  })
  it('원천 목표와 초점을 일치시키며 근거로 돌아가기는 같은 source 버튼을 복원한다', async () => {
    const api = mocks()
    render(<ServerTcaLineagePanel {...props} />)
    const user = await start()
    await user.click(screen.getByRole('button', { name: /총비용 근거 ·/ }))
    const button = await screen.findByRole('button', {
      name: `고정 원천 조회 · ${lineageBinding.evidence.id}`,
    })
    await user.click(button)
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: '선택한 고정 원천 상세' })).toHaveFocus(),
    )
    expect(api.evidence).toHaveBeenCalledWith(
      props.scope,
      snapshot,
      lineageBinding,
      expect.any(AbortSignal),
    )
    await user.click(screen.getByRole('button', { name: '비용 근거로 돌아가기' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: button.textContent! })).toHaveFocus(),
    )
    expect(
      screen.queryByRole('region', { name: '현재 권한으로 읽은 고정 원천' }),
    ).not.toBeInTheDocument()
  })
  it('현재 restricted는 비용·원천을 제거하고 parent 금액/CSV 무효화에 같은 projection을 전달한다', async () => {
    const api = mocks(),
      onProjection = vi.fn()
    render(<ServerTcaLineagePanel {...props} onProjection={onProjection} />)
    const user = await start()
    api.read.mockResolvedValueOnce({ view: lineageRestricted, ledger: null, allocation: null })
    await user.click(screen.getByRole('button', { name: /총비용 근거 ·/ }))
    await screen.findAllByText(/EVIDENCE_ACCESS_REVOKED/)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText(/3,000,000 KRW/)).not.toBeInTheDocument()
    expect(onProjection).toHaveBeenLastCalledWith(lineageRestricted)
    await user.click(screen.getByRole('button', { name: '고정 근거 닫기' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus())
  })
  it('source 현재 read 실패는 모든 파생금액을 제거하고 이전 원문을 재사용하지 않는다', async () => {
    const api = mocks(),
      onProjection = vi.fn()
    render(<ServerTcaLineagePanel {...props} onProjection={onProjection} />)
    const user = await start()
    await user.click(screen.getByRole('button', { name: /총비용 근거 ·/ }))
    api.evidence.mockRejectedValueOnce(new Error('현재 read 회수'))
    await user.click(await screen.findByRole('button', { name: /고정 원천 조회/ }))
    await screen.findByRole('alert')
    expect(screen.queryAllByText(/KRW/)).toHaveLength(0)
    expect(onProjection).toHaveBeenLastCalledWith(null)
  })
  it('withdrawn은 고정 결과를 보존하며 store 회수는 원문 위치를 가린다', async () => {
    const api = mocks()
    api.evidence.mockResolvedValueOnce({
      snapshot,
      binding: lineageBinding,
      evidence: {
        ...lineageEvidence,
        current: {
          ...lineageEvidence.current,
          state: 'withdrawn',
          newAdoptionAllowed: false,
          reproduction: 'restricted',
        },
      },
    })
    render(<ServerTcaLineagePanel {...props} />)
    const user = await start()
    await user.click(screen.getByRole('button', { name: /총비용 근거 ·/ }))
    await user.click(await screen.findByRole('button', { name: /고정 원천 조회/ }))
    await screen.findByText(/원천 상태 withdrawn/)
    expect(screen.getByRole('dialog')).toHaveTextContent(lineageView.fingerprint)
    expect(
      screen.queryByText(new RegExp(lineageEvidence.fixed.source.sourceLocation)),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('원문 재현 제한')
  })
  it('늦게 도착한 취소 응답은 결과를 채택하지 않으며 반복 클릭은 조회 한 번이다', async () => {
    const api = mocks()
    let resolve!: (v: TcaLineageSnapshot) => void
    api.read.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    const onProjection = vi.fn()
    render(<ServerTcaLineagePanel {...props} onProjection={onProjection} />)
    const user = userEvent.setup()
    await user.tripleClick(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
    expect(api.read).toHaveBeenCalledTimes(1)
    await user.clear(screen.getByRole('textbox'))
    resolve(snapshot)
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument())
    expect(onProjection).not.toHaveBeenCalledWith(lineageView)
  })
  it('다른 조직으로 전환하면 고정 금액과 열린 근거를 제거한다', async () => {
    mocks()
    const { rerender } = render(<ServerTcaLineagePanel {...props} />)
    await start()
    rerender(
      <ServerTcaLineagePanel
        {...props}
        scope={{ ...props.scope, organizationId: '00000000-0000-4000-8000-000000000999' }}
      />,
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('재방문은 조직·모드별 실행 ID만 복원하고 현재 서버 read를 다시 호출한다', async () => {
    const api = mocks()
    sessionStorage.setItem(
      `enterprise-tca-lineage-run:${props.scope.organizationId}:${props.scope.dataMode}`,
      lineageView.runId,
    )
    render(<ServerTcaLineagePanel {...props} initialRunId={undefined} />)
    await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
    expect(screen.getByRole('textbox')).toHaveValue(lineageView.runId)
    expect(api.read).toHaveBeenCalledWith(props.scope, lineageView.runId, expect.any(AbortSignal))
    expect(sessionStorage.length).toBe(1)
    expect(sessionStorage.getItem(sessionStorage.key(0)!)).toBe(lineageView.runId)
  })
})
