import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerTcaLineagePanel } from '@/app/enterprise/server/server-tca-lineage-panel'
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
import { EnterpriseTcaLineageApiClient } from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ExportedFile } from '@/application/ports/result-exporter'
import {
  lineageView,
  lineageLedger,
  lineageRestricted,
} from '../../../support/enterprise-ui-lineage'
const snapshot = { view: lineageView, ledger: lineageLedger, allocation: null }
const file: ExportedFile = {
  fileName: 'fixed-tc.csv',
  mimeType: 'text/csv; charset=utf-8',
  content: 'runId,fingerprint\r\n' + lineageView.runId + ',' + lineageView.fingerprint + '\r\n',
}
const props = {
  scope: { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode },
  initialRunId: lineageView.runId,
  api: new PlatformApiClient({ getToken: async () => 'synthetic' }),
  download: vi.fn(),
}
const create = vi.fn((value: Blob | MediaSource) => {
    void value
    return 'blob:synthetic-tc'
  }),
  revoke = vi.fn(),
  nativeURL = globalThis.URL
beforeEach(() => {
  sessionStorage.clear()
  class FixtureURL extends nativeURL {
    static override createObjectURL = create
    static override revokeObjectURL = revoke
  }
  vi.stubGlobal('URL', FixtureURL)
})
function mocks() {
  vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockResolvedValue(snapshot)
  return vi
    .spyOn(EnterpriseTcaLineageApiClient.prototype, 'exportCsv')
    .mockResolvedValue({ snapshot, file })
}
async function start(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
  await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
}
describe('TC CSV download와 기존 결과 제거 조립', () => {
  it('서버 CSV bytes의 Blob/filename을 내려받고 URL을 정리한다', async () => {
    const api = mocks(),
      clicked: { href: string; download: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download })
    })
    render(<ServerTcaLineagePanel {...props} />)
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }))
    await screen.findByText(/다운로드 fixed-tc.csv/)
    expect(api).toHaveBeenCalledWith(props.scope, snapshot, 'full', expect.any(AbortSignal))
    expect(create.mock.calls[0]?.[0]).toBeInstanceOf(Blob)
    expect((create.mock.calls[0]![0] as Blob).size).toBe(new Blob([file.content]).size)
    expect(clicked).toEqual([{ href: 'blob:synthetic-tc', download: file.fileName }])
    expect(revoke).toHaveBeenCalledWith('blob:synthetic-tc')
  })
  it('다운로드 뒤 접근 회수는 이전 파일/금액을 없애고 full을 비활성화한다', async () => {
    const api = mocks()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<ServerTcaLineagePanel {...props} />)
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }))
    await screen.findByText(/다운로드 fixed-tc.csv/)
    api.mockResolvedValueOnce({
      snapshot: { view: lineageRestricted, ledger: null, allocation: null },
      file: null,
    })
    await user.click(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' })).toBeDisabled(),
    )
    expect(screen.queryByText(/다운로드 fixed-tc.csv/)).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '고정 TC 제한 메타 CSV 다운로드' })).toBeEnabled()
  })
  it('새 조회 오류는 이전 성공파일을 되살리지 않는다', async () => {
    const api = mocks()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<ServerTcaLineagePanel {...props} />)
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }))
    await screen.findByText(/다운로드 fixed-tc.csv/)
    api.mockRejectedValueOnce(new Error('HTTP403 현재 보고권리 회수'))
    await user.click(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' }))
    await screen.findByRole('alert')
    expect(screen.queryByText(/다운로드 fixed-tc.csv/)).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('항상 mount된 leaf callback은 기존 ServerTcaPanel의 금액과 CSV를 같은 요청에서 제거한다', async () => {
    let resolve!: (v: typeof snapshot) => void
    vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    function Host() {
      const [view, setView] = useState<TcaEvaluationView | null>(lineageView),
        [oldFile, setOldFile] = useState<ExportedFile | null>({
          ...file,
          fileName: 'OLD.csv',
          content: 'OLD_PRIVATE_AMOUNT',
        })
      return (
        <>
          <ServerTcaPanel
            initial={lineageView.document.scenario}
            view={view}
            preview={null}
            file={oldFile}
            busy={false}
            actions={{
              preview: vi.fn(),
              freeze: vi.fn(),
              read: vi.fn(),
              exportCsv: vi.fn(),
              invalidatePreview: vi.fn(),
            }}
          />
          <ServerTcaLineagePanel
            {...props}
            onProjection={(v) => {
              setView(v)
              setOldFile(null)
            }}
          />
        </>
      )
    }
    render(<Host />)
    expect(screen.getByRole('textbox', { name: '서버 CSV 본문' })).toHaveValue('OLD_PRIVATE_AMOUNT')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
    expect(screen.queryByRole('textbox', { name: '서버 CSV 본문' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('tc-fixed-total')).not.toBeInTheDocument()
    resolve(snapshot)
    await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
    expect(screen.queryByText('OLD.csv')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' })).toBeEnabled()
  })
})
