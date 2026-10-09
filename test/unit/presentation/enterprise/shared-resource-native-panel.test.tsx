import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EnterpriseSharedResourceApiClient } from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
import { EnterpriseTcaLedgerApiClient } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import * as keys from '@/app/enterprise/server/server-persistent-command-key'
import { ServerSharedResourceLedgerPanel } from '@/app/enterprise/server/server-shared-resource-ledger-panel'
import {
  sharedNative,
  sharedPreview,
  nativeScope,
  nativeScenario,
  nativeDocument,
  nativeTcView,
  nativeTcRecord,
  nativeId,
} from '../../../support/enterprise-ui-native-selections'
const props = {
  bootstrap: { scenario: nativeScenario },
  poolId: sharedNative.allocation.poolId,
  poolRevisionId: sharedNative.allocation.poolRevisionId,
  allocationRevisionId: sharedNative.allocation.allocationRevisionId,
  parentBusy: false,
}
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, '', '/enterprise/synthetic-server/screens/resources')
})
function mocks() {
  vi.spyOn(keys, 'serverPersistentCommandKey').mockResolvedValue(nativeId(990))
  const preview = vi
    .spyOn(EnterpriseSharedResourceApiClient.prototype, 'preview')
    .mockResolvedValue(sharedPreview)
  const save = vi.spyOn(EnterpriseSharedResourceApiClient.prototype, 'save').mockResolvedValue({
    ...nativeScope,
    ...sharedNative,
    ledgerId: sharedNative.revision.entityId,
    generation: 1,
    previewFingerprint: sharedPreview.previewFingerprint,
  })
  const read = vi
    .spyOn(EnterpriseSharedResourceApiClient.prototype, 'read')
    .mockResolvedValue(sharedNative)
  const tcPreview = vi
    .spyOn(EnterpriseTcaApiClient.prototype, 'preview')
    .mockResolvedValue(nativeDocument)
  const freeze = vi
    .spyOn(EnterpriseTcaApiClient.prototype, 'freeze')
    .mockResolvedValue(nativeTcRecord)
  const tcRead = vi.spyOn(EnterpriseTcaApiClient.prototype, 'read').mockResolvedValue(nativeTcView)
  return { preview, save, read, tcPreview, freeze, tcRead }
}
async function prepare(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '공유 배부 native 원장 미리보기' })).toBeEnabled(),
  )
  await user.click(screen.getByRole('button', { name: '공유 배부 native 원장 미리보기' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '공유 배부 원장 고정 확인' })).toBeEnabled(),
  )
}
describe('공유 배부 선택의 native 저장·새 TC controller', () => {
  it('취소는 write0, 반복 확인은 write1이며 서버 fixed read 뒤의 원장만 새 TC로 고정한다', async () => {
    const user = userEvent.setup(),
      api = mocks()
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await prepare(user)
    await user.click(screen.getByRole('button', { name: '공유 배부 원장 고정 확인' }))
    await user.click(screen.getByRole('button', { name: '공유 배부 저장 취소' }))
    expect(api.save).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '공유 배부 원장 고정 확인' }))
    const confirm = screen.getByRole('button', { name: '공유 배부 서버 저장' })
    await user.tripleClick(confirm)
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1))
    expect(api.save.mock.calls[0]?.[1]).toEqual({
      allocationRevisionId: props.allocationRevisionId,
      boundaryRevisionId: sharedNative.boundary.id,
      previewFingerprint: sharedPreview.previewFingerprint,
    })
    expect(api.read).toHaveBeenCalledWith(
      nativeScenario.tca,
      sharedNative.revision.id,
      expect.any(AbortSignal),
    )
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '공유 원장 새 TC 고정 확인' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 고정 확인' }))
    await user.click(screen.getByRole('button', { name: '공유 배부 서버 저장' }))
    await waitFor(() => expect(api.freeze).toHaveBeenCalledTimes(1))
    expect(api.freeze.mock.calls[0]?.[1]).toMatchObject({
      previewFingerprint: nativeDocument.fingerprint,
      scenario: {
        tca: {
          ledgerRevisionId: sharedNative.revision.id,
          ledgerHash: sharedNative.revision.payloadHash,
        },
      },
    })
    expect(screen.getByTestId('tc-fixed-total')).toHaveTextContent('1,800,000 KRW')
  })
  it('새 배부 선택·편집은 과거 고정 결과를 유지하며 신규 TC를 막고 현재read 실패는 금액을 제거한다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScenario.tca.organizationId}:demo:${props.poolId}`
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':ledger', sharedNative.revision.id)
    const { rerender } = render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(screen.getByTestId('shared-resource-original')).toHaveTextContent('3,000,000 KRW'),
    )
    expect(api.save).not.toHaveBeenCalled()
    rerender(<ServerSharedResourceLedgerPanel {...props} allocationRevisionId={nativeId(899)} />)
    expect(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' })).toBeDisabled()
    expect(screen.getByTestId('shared-resource-original')).toHaveTextContent('3,000,000 KRW')
    api.read.mockRejectedValueOnce(new Error('HTTP 403 현재 read 회수'))
    await user.click(screen.getByRole('button', { name: '공유 고정 원장 현재 읽기 조회' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('403'))
    expect(screen.queryByTestId('shared-resource-original')).not.toBeInTheDocument()
  })
  it('TC restricted projection은 이전 TC 미리보기와 공유 비용을 함께 제거한다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScenario.tca.organizationId}:demo:${props.poolId}`
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':ledger', sharedNative.revision.id)
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':tc', nativeTcView.runId)
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() => expect(screen.getByTestId('tc-fixed-total')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' }))
    await waitFor(() => expect(screen.getByTestId('tc-preview-total')).toBeInTheDocument())
    api.tcRead.mockResolvedValueOnce({
      ...nativeTcView,
      access: 'restricted',
      document: null,
      restrictionCodes: ['FORBIDDEN'],
    })
    await user.click(screen.getByRole('button', { name: '공유 TC 현재 읽기 조회' }))
    await waitFor(() => expect(screen.queryByTestId('tc-fixed-total')).not.toBeInTheDocument())
    expect(screen.queryByTestId('tc-preview-total')).not.toBeInTheDocument()
    expect(screen.queryByTestId('shared-resource-original')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기' })).toBeDisabled()
  })
  it('TC 고정 응답의 ledger pin이 선택과 다르면 결과를 화면에 채택하지 않는다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScenario.tca.organizationId}:demo:${props.poolId}`
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':ledger', sharedNative.revision.id)
    api.tcRead.mockResolvedValueOnce({
      ...nativeTcView,
      document: {
        ...nativeDocument,
        scenario: {
          ...nativeScenario,
          tca: { ...nativeScenario.tca, ledgerRevisionId: nativeId(899) },
        },
      },
    })
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '공유 원장 새 TC 고정 확인' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 고정 확인' }))
    await user.click(screen.getByRole('button', { name: '공유 배부 서버 저장' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('선택한 공유 원장'))
    expect(screen.queryByTestId('tc-fixed-total')).not.toBeInTheDocument()
  })

  it('저장한 편집 원장의 동일 배부 경계를 읽기로 선택하고 재방문에도 기억한다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScope.organizationId}:demo:${props.poolId}`
    sessionStorage.setItem('enterprise-server-ref:editableLedger', sharedNative.revision.entityId)
    const ledgerRead = vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'read').mockResolvedValue({
      ...nativeScope,
      ledgerId: sharedNative.revision.entityId,
      generation: 1,
      boundary: sharedNative.boundary,
      revision: sharedNative.revision,
    })
    const { unmount } = render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '편집 원장의 선택 배부 경계 가져오기' }),
      ).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '편집 원장의 선택 배부 경계 가져오기' }))
    await waitFor(() => expect(ledgerRead).toHaveBeenCalledTimes(1))
    expect(ledgerRead).toHaveBeenCalledWith(
      nativeScenario.tca,
      sharedNative.revision.entityId,
      undefined,
      expect.any(AbortSignal),
    )
    expect(sessionStorage.getItem('enterprise-server-ref:' + prefix + ':boundary')).toBe(
      sharedNative.boundary.id,
    )
    expect(api.save).not.toHaveBeenCalled()
    unmount()
    render(
      <ServerSharedResourceLedgerPanel
        {...props}
        bootstrap={{
          scenario: {
            ...nativeScenario,
            tca: { ...nativeScenario.tca, boundaryRevisionId: nativeId(898) },
          },
        }}
      />,
    )
    await waitFor(() =>
      expect(screen.getByLabelText('공유 원장 고정 비용 경계 ID')).toHaveValue(
        sharedNative.boundary.id,
      ),
    )
  })
  it('편집 원장의 배부 개정 불일치는 선택하지 않고 write 없이 오류를 표시한다', async () => {
    const api = mocks(),
      user = userEvent.setup()
    sessionStorage.setItem('enterprise-server-ref:editableLedger', sharedNative.revision.entityId)
    vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'read').mockResolvedValue({
      ...nativeScope,
      ledgerId: sharedNative.revision.entityId,
      generation: 1,
      boundary: { ...sharedNative.boundary, allocationPolicyRevisionId: nativeId(898) },
      revision: sharedNative.revision,
    })
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '편집 원장의 선택 배부 경계 가져오기' }),
      ).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '편집 원장의 선택 배부 경계 가져오기' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('배부 정책'))
    expect(api.save).not.toHaveBeenCalled()
    expect(screen.queryByTestId('shared-resource-original')).not.toBeInTheDocument()
  })
  it('서버 CSV는 현재 고정 지문·full projection으로 요청하며 읽기 회수 뒤 파일 표시도 제거한다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScope.organizationId}:demo:${props.poolId}`
    const createUrl = vi.fn(() => 'blob:synthetic-fixed'),
      revokeUrl = vi.fn(),
      downloaded: { href: string; filename: string }[] = []
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = createUrl
        static override revokeObjectURL = revokeUrl
      },
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded.push({ href: this.href, filename: this.download })
    })
    const csv = vi.spyOn(EnterpriseTcaApiClient.prototype, 'exportCsv').mockResolvedValue({
      fileName: 'synthetic-fixed.csv',
      mimeType: 'text/csv',
      content: 'fixture metadata',
    })
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':ledger', sharedNative.revision.id)
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':tc', nativeTcView.runId)
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '공유 고정 TC 서버 CSV 받기' }))
    await waitFor(() =>
      expect(screen.getByText('서버 CSV synthetic-fixed.csv')).toBeInTheDocument(),
    )
    expect(csv).toHaveBeenCalledWith(
      nativeScenario.tca,
      nativeTcView.runId,
      nativeTcView.fingerprint,
      'full',
      expect.any(AbortSignal),
    )
    expect(createUrl).toHaveBeenCalledWith(expect.any(Blob))
    expect(downloaded).toEqual([{ href: 'blob:synthetic-fixed', filename: 'synthetic-fixed.csv' }])
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:synthetic-fixed'), {
      timeout: 2000,
    })
    vi.unstubAllGlobals()
    api.tcRead.mockRejectedValueOnce(new Error('HTTP 403 현재 read 회수'))
    await user.click(screen.getByRole('button', { name: '공유 TC 현재 읽기 조회' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('403'))
    expect(screen.queryByText('서버 CSV synthetic-fixed.csv')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tc-fixed-total')).not.toBeInTheDocument()
  })
  it('새 TC 미리보기의 경계 pin 불일치를 거절하고 고정 명령을 비활성화한다', async () => {
    const api = mocks(),
      user = userEvent.setup(),
      prefix = `shared-native:${nativeScope.organizationId}:demo:${props.poolId}`
    sessionStorage.setItem('enterprise-server-ref:' + prefix + ':ledger', sharedNative.revision.id)
    api.tcPreview.mockResolvedValueOnce({
      ...nativeDocument,
      scenario: { ...nativeScenario, tca: { ...nativeScenario.tca, boundaryHash: 'b'.repeat(64) } },
    })
    render(<ServerSharedResourceLedgerPanel {...props} />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '공유 원장 새 TC 미리보기' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('선택한 공유 원장'))
    expect(screen.queryByTestId('tc-preview-total')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '공유 원장 새 TC 고정 확인' })).toBeDisabled()
    expect(api.freeze).not.toHaveBeenCalled()
  })
})
