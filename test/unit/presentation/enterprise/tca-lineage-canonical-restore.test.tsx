import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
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
  lineageRestricted,
} from '../../../support/enterprise-ui-lineage'
const snapshot: TcaLineageSnapshot = { view: lineageView, ledger: lineageLedger, allocation: null }
const props = {
  scope: { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode },
  initialRunId: lineageView.runId,
  api: new PlatformApiClient({ getToken: async () => 'synthetic' }),
}
const key = `enterprise-tca-lineage-run:${props.scope.organizationId}:${props.scope.dataMode}`
beforeEach(() => sessionStorage.clear())
function remembered() {
  sessionStorage.setItem(key, lineageView.runId)
}
describe('정식 TC 화면의 현재 권한 조회와 재방문', () => {
  it('이전에 확인한 같은 ID를 현재 권한으로 복원하고 부모의 새 미리보기를 유지합니다', async () => {
    remembered()
    const read = vi
      .spyOn(EnterpriseTcaLineageApiClient.prototype, 'read')
      .mockResolvedValue(snapshot)
    function Host() {
      const [preview, setPreview] = useState(true)
      return (
        <>
          {preview && <p>NEW_PREVIEW_PENDING_FREEZE</p>}
          <ServerTcaLineagePanel {...props} onProjection={() => setPreview(false)} />
        </>
      )
    }
    render(<Host />)
    await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
    expect(screen.getByText('NEW_PREVIEW_PENDING_FREEZE')).toBeInTheDocument()
    expect(read).toHaveBeenCalledWith(props.scope, lineageView.runId, expect.any(AbortSignal))
    expect(sessionStorage.length).toBe(1)
    expect(sessionStorage.getItem(key)).toBe(lineageView.runId)
  })
  it('부모가 새로 고정한 다른 실행을 전달하면 이전 실행을 되살리지 않습니다', async () => {
    remembered()
    const read = vi
      .spyOn(EnterpriseTcaLineageApiClient.prototype, 'read')
      .mockResolvedValue(snapshot)
    render(<ServerTcaLineagePanel {...props} initialRunId="00000000-0000-4000-8000-000000009999" />)
    await waitFor(() =>
      expect(screen.getByRole('textbox')).toHaveValue('00000000-0000-4000-8000-000000009999'),
    )
    expect(read).not.toHaveBeenCalled()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('현재 조회가 제한되면 부모에도 제한 상태를 전달하고 비용 상세를 지웁니다', async () => {
    remembered()
    const restricted = { view: lineageRestricted, ledger: null, allocation: null }
    vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockResolvedValue(restricted)
    const projection = vi.fn()
    render(<ServerTcaLineagePanel {...props} download={vi.fn()} onProjection={projection} />)
    await waitFor(() => expect(projection).toHaveBeenLastCalledWith(lineageRestricted))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '고정 TC 전체 CSV 다운로드' })).toBeDisabled()
  })
  it('복원 후 명시적으로 조회하면 응답을 기다리는 동안 부모의 이전 금액을 지웁니다', async () => {
    remembered()
    const read = vi
      .spyOn(EnterpriseTcaLineageApiClient.prototype, 'read')
      .mockResolvedValue(snapshot)
    const projection = vi.fn()
    render(<ServerTcaLineagePanel {...props} onProjection={projection} />)
    await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
    expect(projection).not.toHaveBeenCalled()
    let resolve!: (value: TcaLineageSnapshot) => void
    read.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '현재 권한으로 고정 TC 근거 조회' }))
    expect(projection).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    resolve(snapshot)
    await screen.findByRole('table', { name: '현재 권한의 고정 TC 금액' })
    expect(projection).toHaveBeenLastCalledWith(lineageView)
  })
  it('복원에 실패하면 전달받은 금액을 지우고 캐시 금액을 재사용하지 않습니다', async () => {
    remembered()
    vi.spyOn(EnterpriseTcaLineageApiClient.prototype, 'read').mockRejectedValue(
      new Error('HTTP403 fresh read denied'),
    )
    const projection = vi.fn()
    render(<ServerTcaLineagePanel {...props} onProjection={projection} />)
    await screen.findByRole('alert')
    expect(projection).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
