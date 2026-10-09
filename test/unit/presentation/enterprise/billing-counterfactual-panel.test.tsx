import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServerBillingScopePanel } from '@/app/enterprise/server/server-billing-scope-panel'
import { EnterpriseBillingScopeApiClient } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import * as session from '@/app/enterprise/server/server-workspace-session'
import * as keys from '@/app/enterprise/server/server-persistent-command-key'
import {
  counterBootstrap,
  counterFixture,
  counterImport,
  counterPreview,
  counterMapping,
  counterComparison,
} from '../../../support/enterprise-ui-counterfactual-controller'
import { nativeId, nativeTcView } from '../../../support/enterprise-ui-native-selections'
vi.mock('@/app/enterprise/server/server-billing-native-ledger-panel', () => ({
  ServerBillingNativeLedgerPanel: () => null,
}))
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, '', '/enterprise/synthetic-server/screens/actuals')
})
function mocks(remember = true) {
  vi.spyOn(session, 'localSyntheticToken').mockResolvedValue('synthetic-session')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(counterBootstrap))))
  vi.spyOn(keys, 'serverPersistentCommandKey').mockResolvedValue(nativeId(990))
  vi.spyOn(EnterpriseBillingScopeApiClient.prototype, 'fixtures').mockResolvedValue([
    counterFixture,
  ])
  vi.spyOn(EnterpriseBillingScopeApiClient.prototype, 'preview').mockResolvedValue(counterPreview)
  vi.spyOn(EnterpriseBillingScopeApiClient.prototype, 'readImport').mockResolvedValue(counterImport)
  vi.spyOn(EnterpriseBillingScopeApiClient.prototype, 'read').mockResolvedValue(counterMapping)
  vi.spyOn(EnterpriseBillingScopeApiClient.prototype, 'compare').mockResolvedValue(
    counterComparison,
  )
  const revise = vi
    .spyOn(EnterpriseBillingScopeApiClient.prototype, 'revise')
    .mockResolvedValue(counterMapping)
  const create = vi
    .spyOn(EnterpriseBillingScopeApiClient.prototype, 'create')
    .mockResolvedValue(counterMapping)
  const read = vi.spyOn(EnterpriseTcaApiClient.prototype, 'read').mockResolvedValue(nativeTcView)
  if (remember)
    sessionStorage.setItem('enterprise-server-ref:billingMapping', counterMapping.mappingId)
  return { revise, create, read }
}
async function previewAndMap(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '청구 미리보기 저장 확인' })).toBeEnabled(),
  )
  await user.click(screen.getByRole('button', { name: '청구 미리보기 저장 확인' }))
  await user.click(screen.getByRole('button', { name: '청구 단계 저장' }))
  await waitFor(() =>
    expect(screen.getByLabelText('청구 사건 ID · unit-billing-row')).toBeInTheDocument(),
  )
  await user.type(screen.getByLabelText('청구 사건 ID · unit-billing-row'), 'unit-billing-event')
  await user.click(screen.getByRole('button', { name: '청구 비교 범위 새 개정 확인' }))
}
describe('청구 반사실 선택·저장 controller', () => {
  it('재방문한 v2 선택을 복원하고 취소 write0·반복 확인 write1 및 현재read를 거쳐 CAS 저장한다', async () => {
    const api = mocks(),
      user = userEvent.setup()
    render(<ServerBillingScopePanel />)
    await waitFor(() =>
      expect(screen.getByLabelText('재현 고정 TC 실행 ID')).toHaveValue(nativeTcView.runId),
    )
    expect(api.revise).not.toHaveBeenCalled()
    await previewAndMap(user)
    await user.click(screen.getByRole('button', { name: '청구 저장 취소' }))
    expect(api.revise).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '청구 비교 범위 새 개정 확인' }))
    await user.tripleClick(screen.getByRole('button', { name: '청구 단계 저장' }))
    await waitFor(() => expect(api.revise).toHaveBeenCalledTimes(1))
    expect(api.read).toHaveBeenCalledTimes(1)
    expect(api.revise.mock.calls[0]?.[2].counterfactual).toMatchObject({
      reproducedRunId: nativeTcView.runId,
      steps: expect.arrayContaining([{ factor: 'scope', runId: null }]),
    })
    expect(api.revise.mock.calls[0]?.[3]).toEqual({
      revisionId: counterMapping.revision.id,
      generation: counterMapping.generation,
    })
    expect(JSON.stringify(api.revise.mock.calls[0]?.[2].counterfactual)).not.toMatch(
      /amount|document|engineArtifactHash/,
    )
  })
  it('고정 실행 currentread 제한은 새 mapping write를 차단하고 선택 초안을 보존한다', async () => {
    const api = mocks(),
      user = userEvent.setup()
    api.read.mockResolvedValue({
      ...nativeTcView,
      access: 'restricted',
      document: null,
      restrictionCodes: ['FORBIDDEN'],
    })
    render(<ServerBillingScopePanel />)
    await previewAndMap(user)
    await user.click(screen.getByRole('button', { name: '청구 단계 저장' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('현재 읽기'))
    expect(api.revise).not.toHaveBeenCalled()
    expect(api.create).not.toHaveBeenCalled()
    expect(screen.getByLabelText('재현 고정 TC 실행 ID')).toHaveValue(nativeTcView.runId)
    expect(screen.queryByTestId('billing-mapping')).not.toBeInTheDocument()
  })
})
