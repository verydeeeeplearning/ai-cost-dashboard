import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
import { ServerTcaLineageMount } from '@/app/enterprise/server/server-tca-lineage-mount'
import { EnterpriseTcaLineageApiClient } from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { lineageView, lineageLedger } from '../../../support/enterprise-ui-lineage'

const snapshot = { view: lineageView, ledger: lineageLedger, allocation: null }
const props = {
  scope: { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode },
  initialRunId: lineageView.runId,
  api: new PlatformApiClient({ getToken: async () => 'synthetic' }),
}
const actions = {
  preview: vi.fn(),
  freeze: vi.fn(),
  read: vi.fn(),
  exportCsv: vi.fn(),
  invalidatePreview: vi.fn(),
}
beforeEach(() => sessionStorage.clear())

describe('정식 TC 근거 패널 조립', () => {
  it('view가 없어져도 고정 슬롯은 유지하고 기존 금액·CSV 표시는 사용하지 않는다', () => {
    const common = {
      initial: lineageView.document.scenario,
      view: lineageView,
      preview: null,
      file: { fileName: 'old.csv', mimeType: 'text/csv', content: 'OLD_PRIVATE_AMOUNT' },
      busy: false,
      actions,
      fixedResult: <p>현재 권한 근거 조회 슬롯</p>,
    }
    const { rerender } = render(<ServerTcaPanel {...common} />)
    expect(screen.getByText('현재 권한 근거 조회 슬롯')).toBeInTheDocument()
    expect(screen.queryByText('old.csv')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('OLD_PRIVATE_AMOUNT')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tc-fixed-total')).not.toBeInTheDocument()
    rerender(<ServerTcaPanel {...common} view={null} file={null} />)
    expect(screen.getByText('현재 권한 근거 조회 슬롯')).toBeInTheDocument()
  })
  it('부모 요청이 시작되면 진행 중 조회를 abort하고 늦은 금액을 채택하지 않는다', async () => {
    let complete!: (value: typeof snapshot) => void
    let signal: AbortSignal | undefined
    vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockImplementation(
      (_scope, _id, readSignal) => {
        signal = readSignal
        return new Promise((resolve) => {
          complete = resolve
        })
      },
    )
    const projection = vi.fn()
    const { rerender } = render(
      <ServerTcaLineageMount {...props} parentBusy={false} onProjection={projection} />,
    )
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
    await waitFor(() => expect(signal).toBeDefined())
    rerender(<ServerTcaLineageMount {...props} parentBusy onProjection={projection} />)
    expect(signal!.aborted).toBe(true)
    complete(snapshot)
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument())
    expect(projection.mock.calls.every(([view]) => view === null)).toBe(true)
  })
  it('부모 요청 뒤 다시 mount된 조회는 같은 고정 실행을 현재 권한으로 읽는다', async () => {
    const read = vi
      .spyOn(EnterpriseTcaLineageApiClient.prototype, 'read')
      .mockResolvedValue(snapshot)
    const projection = vi.fn()
    const { rerender } = render(
      <ServerTcaLineageMount {...props} parentBusy onProjection={projection} />,
    )
    expect(
      screen.queryByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }),
    ).not.toBeInTheDocument()
    rerender(<ServerTcaLineageMount {...props} parentBusy={false} onProjection={projection} />)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
    await waitFor(() => expect(projection).toHaveBeenCalledWith(lineageView))
    expect(read).toHaveBeenCalledWith(props.scope, lineageView.runId, expect.any(AbortSignal))
  })
})
