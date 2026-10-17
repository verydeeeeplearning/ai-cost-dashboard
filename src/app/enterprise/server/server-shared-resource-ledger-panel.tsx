'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import {
  EnterpriseSharedResourceApiClient,
  type SharedResourceNativeView,
  type SharedResourceNativePreview,
} from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
import { EnterpriseTcaLedgerApiClient } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import { serverPersistentCommandKey } from './server-persistent-command-key'
import {
  sharedLedgerMatchesSelection,
  sharedLedgerScenario,
  sharedLedgerResultMatches,
} from './shared-resource-native-selection'
import { SharedResourceAllocationDetail } from '@/presentation/enterprise/shared-resource-allocation-detail'
import { TcaResultDetail, formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenAction,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseSharedResourceApiClient(serverWorkspaceApi),
  ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi),
  files = new EnterprisePostFileClient({ getToken: localSyntheticToken }),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi, (path, body, signal) =>
    files.download(path, body, signal),
  )
export function ServerSharedResourceLedgerPanel({
  bootstrap: b,
  poolId,
  poolRevisionId,
  allocationRevisionId,
  parentBusy,
}: {
  readonly bootstrap: Pick<ServerWorkspaceBootstrap, 'scenario'>
  readonly poolId: string
  readonly poolRevisionId: string
  readonly allocationRevisionId: string
  readonly parentBusy: boolean
}) {
  const scope = b.scenario.tca,
    prefix = `shared-native:${scope.organizationId}:${scope.dataMode}:${poolId}`,
    [boundaryId, setBoundaryId] = useState(b.scenario.tca.boundaryRevisionId),
    [preview, setPreview] = useState<SharedResourceNativePreview | null>(null),
    [native, setNative] = useState<SharedResourceNativeView | null>(null),
    [tcPreview, setTcPreview] = useState<ResultDocument3 | null>(null),
    [tcView, setTcView] = useState<TcaEvaluationView | null>(null),
    [download, setDownload] = useState(''),
    [dialog, setDialog] = useState<'ledger' | 'tc' | null>(null)
  const command = useServerCommand(() => {
    setPreview(null)
    setNative(null)
    setTcPreview(null)
    setTcView(null)
    setDownload('')
    setDialog(null)
  })
  const selected = { allocationRevisionId, boundaryRevisionId: boundaryId.trim().toLowerCase() },
    current = !!native && sharedLedgerMatchesSelection(native, selected, poolRevisionId),
    previewCurrent =
      !!preview &&
      preview.allocation.allocationRevisionId === selected.allocationRevisionId &&
      preview.allocation.poolRevisionId === poolRevisionId &&
      preview.boundary.id === selected.boundaryRevisionId,
    blocked = parentBusy || command.busy
  const checkScope = (value: SharedResourceNativeView | SharedResourceNativePreview) => {
    if (
      value.boundary.organizationId !== scope.organizationId ||
      value.boundary.dataMode !== scope.dataMode ||
      value.allocation.organizationId !== scope.organizationId ||
      value.allocation.dataMode !== scope.dataMode
    )
      throw new Error('같은 조직·자료 모드의 고정 공유 원장이 필요합니다.')
  }
  const applyTcView = (value: TcaEvaluationView) => {
    if (
      value.organizationId !== scope.organizationId ||
      value.dataMode !== scope.dataMode ||
      (value.document &&
        (value.fingerprint !== value.document.fingerprint ||
          value.document.scenario.tca.organizationId !== scope.organizationId ||
          value.document.scenario.tca.dataMode !== scope.dataMode))
    )
      throw new Error('같은 조직의 고정 TC projection이 필요합니다.')
    setTcView(value)
    setTcPreview(null)
    setDownload('')
    if (value.access !== 'available' || !value.document) {
      setNative(null)
      setPreview(null)
    }
  }
  const read = async (signal: AbortSignal) => {
    const remembered = serverRef(prefix + ':boundary')
    if (remembered) setBoundaryId(remembered)
    const id = serverRef(prefix + ':ledger'),
      run = serverRef(prefix + ':tc')
    if (id) {
      const value = await api.read(scope, id, signal)
      checkScope(value)
      if (value.revision.id !== id || value.revision.boundaryRevisionId !== value.boundary.id)
        throw new Error('요청한 고정 원장과 다릅니다.')
      signal.throwIfAborted()
      setNative(value)
    }
    if (run) {
      const value = await tca.read(scope, run, signal)
      if (value.runId !== run) throw new Error('요청한 고정 TC와 다릅니다.')
      signal.throwIfAborted()
      applyTcView(value)
    }
  }
  useServerInitialLoad(read, command.run)
  const save = () =>
    command.run(async (signal) => {
      if (dialog === 'ledger') {
        if (!preview || !previewCurrent) throw new Error('현재 배부·경계의 미리보기가 필요합니다.')
        const body = { ...selected, previewFingerprint: preview.previewFingerprint },
          key = await serverPersistentCommandKey(prefix + ':save', body)
        const saved = await api.save(scope, body, key, signal),
          fixed = await api.read(scope, saved.revision.id, signal)
        checkScope(fixed)
        if (
          !sharedLedgerMatchesSelection(fixed, selected, poolRevisionId) ||
          fixed.revision.id !== saved.revision.id ||
          fixed.revision.payloadHash !== saved.revision.payloadHash
        )
          throw new Error('서버의 고정 원장과 선택·지문이 다릅니다.')
        signal.throwIfAborted()
        setNative(fixed)
        setPreview(null)
        setTcPreview(null)
        setDownload('')
        rememberServerRef(prefix + ':ledger', fixed.revision.id)
        rememberServerRef(prefix + ':boundary', fixed.boundary.id)
      } else if (dialog === 'tc') {
        if (
          !native ||
          !current ||
          !tcPreview ||
          tcPreview.scenario.tca.ledgerRevisionId !== native.revision.id ||
          tcPreview.scenario.tca.ledgerHash !== native.revision.payloadHash
        )
          throw new Error('현재 공유 원장의 새 TC 미리보기가 필요합니다.')
        const body = { scenario: tcPreview.scenario, previewFingerprint: tcPreview.fingerprint },
          key = await serverPersistentCommandKey(prefix + ':tc-save', body)
        const saved = await tca.freeze(scope, body, key, signal),
          view = await tca.read(scope, saved.id, signal)
        if (
          view.runId !== saved.id ||
          view.fingerprint !== tcPreview.fingerprint ||
          (view.document && !sharedLedgerResultMatches(view.document, native))
        )
          throw new Error('고정 TC가 선택한 공유 원장·미리보기와 다릅니다.')
        signal.throwIfAborted()
        applyTcView(view)
        rememberServerRef(prefix + ':tc', saved.id)
      }
      setDialog(null)
    })
  const displayed = previewCurrent ? preview : native
  return (
    <ScreenPanel title="공유 배부 native 원장·새 TC">
      <ScreenNotice title="합성 고정 배부 · 실제 절감 미확인">
        기존 고정 배부와 비용 경계를 선택합니다. 저장은 새 고정 원장을 만들며 원천과 과거 TC를
        변경하지 않습니다. 처리·읽기 권한은 서버가 다시 확인합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <p>선택 배부 고정 개정 {allocationRevisionId}</p>
      <p>
        비용 원장 화면에서 배부 정책에 위 고정 개정 ID를 입력하고 저장한 뒤 경계를 가져옵니다. 같은
        기간·통화·업무 범위의 고정 경계 ID를 직접 입력할 수도 있습니다.
      </p>
      <ScreenAction
        unavailable={blocked}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() =>
          void command.run(async (signal) => {
            const id = serverRef('editableLedger')
            if (!id)
              throw new Error(
                '비용 원장 화면에서 선택 배부 정책을 연결한 원장을 먼저 저장해 주세요.',
              )
            const value = await ledgers.read(scope, id, undefined, signal)
            if (
              value.organizationId !== scope.organizationId ||
              value.dataMode !== scope.dataMode ||
              value.boundary.organizationId !== scope.organizationId ||
              value.boundary.dataMode !== scope.dataMode ||
              value.ledgerId !== id ||
              value.revision.boundaryRevisionId !== value.boundary.id ||
              value.boundary.allocationPolicyRevisionId !== allocationRevisionId
            )
              throw new Error(
                '같은 조직·모드의 원장에 선택한 배부 정책 고정 개정 ID를 연결해 주세요.',
              )
            signal.throwIfAborted()
            setBoundaryId(value.boundary.id)
            setPreview(null)
            setTcPreview(null)
            setDialog(null)
            rememberServerRef(prefix + ':boundary', value.boundary.id)
          })
        }
      >
        편집 원장의 선택 배부 경계 가져오기
      </ScreenAction>
      <label className={styles.form}>
        공유 원장 고정 비용 경계 ID
        <input
          value={boundaryId}
          disabled={blocked}
          onChange={(event) => {
            setBoundaryId(event.target.value)
            setPreview(null)
            setTcPreview(null)
            setDialog(null)
          }}
        />
      </label>
      <ScreenAction
        unavailable={blocked || !boundaryId.trim()}
        unavailableReason={
          blocked ? '요청을 처리하고 있습니다.' : '고정 비용 경계 참조를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            const value = await api.preview(scope, selected, signal)
            checkScope(value)
            if (
              value.allocation.allocationRevisionId !== allocationRevisionId ||
              value.allocation.poolRevisionId !== poolRevisionId ||
              value.boundary.id !== selected.boundaryRevisionId
            )
              throw new Error('선택한 고정 배부 미리보기가 아닙니다.')
            signal.throwIfAborted()
            setPreview(value)
            setTcPreview(null)
            setDialog(null)
          })
        }
      >
        공유 배부 native 원장 미리보기
      </ScreenAction>
      <ScreenAction
        unavailable={blocked || !previewCurrent}
        unavailableReason={
          blocked ? '요청을 처리하고 있습니다.' : '현재 입력과 일치하는 미리보기를 먼저 확인하세요.'
        }
        onClick={() => setDialog('ledger')}
      >
        공유 배부 원장 고정 확인
      </ScreenAction>
      <ScreenAction
        unavailable={blocked || !native}
        unavailableReason={blocked ? '요청을 처리하고 있습니다.' : 'native 원장를 먼저 확인하세요.'}
        onClick={() => void command.run(read)}
      >
        공유 고정 원장 현재 읽기 조회
      </ScreenAction>
      {displayed && (
        <>
          <SharedResourceAllocationDetail
            sourceRevisionId={displayed.allocation.poolRevisionId}
            allocationRevisionId={displayed.allocation.allocationRevisionId}
            original={displayed.allocation.original}
            unallocated={displayed.allocation.unallocated}
            rows={displayed.allocation.allocations}
            capacityStatus={displayed.allocation.capacityStatus}
          />
          <p>
            선택 업무 TC 비용 {formatTcaCost(displayed.total.total)} · 누락{' '}
            {displayed.total.completeness.missingFields.join(', ') || '없음'}
          </p>
        </>
      )}
      {native && (
        <p data-testid="shared-native-ledger">
          고정 원장 {native.revision.id} / {native.revision.payloadHash} ·{' '}
          {current ? '현재 선택과 일치' : '이전 고정 원장 · 새 선택과 다름'}
        </p>
      )}
      <ScreenAction
        unavailable={blocked || !current}
        unavailableReason={
          blocked ? '요청을 처리하고 있습니다.' : '현재 고정 기록를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!native || !current) throw new Error('현재 선택의 고정 원장이 필요합니다.')
            const value = await tca.preview(scope, sharedLedgerScenario(b.scenario, native), signal)
            if (!sharedLedgerResultMatches(value, native))
              throw new Error('새 TC 미리보기가 선택한 공유 원장과 다릅니다.')
            signal.throwIfAborted()
            setTcPreview(value)
          })
        }
      >
        공유 원장 새 TC 미리보기
      </ScreenAction>
      <ScreenAction
        unavailable={blocked || !current || !tcPreview}
        unavailableReason={
          blocked
            ? '요청을 처리하고 있습니다.'
            : !current
              ? '현재 고정 기록를 먼저 확인하세요.'
              : '제공 원가 미리보기를 먼저 확인하세요.'
        }
        onClick={() => setDialog('tc')}
      >
        공유 원장 새 TC 고정 확인
      </ScreenAction>
      {tcPreview && <TcaResultDetail document={tcPreview} preview />}
      {tcView?.document && (
        <>
          <p>
            고정 TC 실행 {tcView.runId} · 원장 {tcView.document.scenario.tca.ledgerRevisionId} ·{' '}
            {native && sharedLedgerResultMatches(tcView.document, native)
              ? '현재 고정 원장'
              : '이전 고정 원장 결과'}
          </p>
          <TcaResultDetail document={tcView.document} />
        </>
      )}
      {tcView?.access === 'restricted' && (
        <p>고정 TC 상세 제한 · {tcView.restrictionCodes.join(', ')}</p>
      )}
      <ScreenAction
        unavailable={blocked || !tcView}
        unavailableReason={
          blocked ? '요청을 처리하고 있습니다.' : '제공 원가 결과를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!tcView) return
            const value = await tca.read(scope, tcView.runId, signal)
            signal.throwIfAborted()
            applyTcView(value)
          })
        }
      >
        공유 TC 현재 읽기 조회
      </ScreenAction>
      <ScreenAction
        unavailable={blocked || !tcView?.document || tcView.access !== 'available'}
        unavailableReason={
          blocked
            ? '요청을 처리하고 있습니다.'
            : !tcView?.document
              ? '읽을 수 있는 고정 문서를 먼저 조회하세요.'
              : '현재 권한으로 고정 자료를 확인할 수 없습니다.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!tcView?.document || tcView.access !== 'available')
              throw new Error('현재 읽기가 허용된 고정 TC가 필요합니다.')
            const file = await tca.exportCsv(
              scope,
              tcView.runId,
              tcView.fingerprint,
              'full',
              signal,
            )
            signal.throwIfAborted()
            const url = URL.createObjectURL(new Blob([file.content], { type: file.mimeType })),
              anchor = document.createElement('a')
            anchor.href = url
            anchor.download = file.fileName
            anchor.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
            setDownload(file.fileName)
          })
        }
      >
        공유 고정 TC 서버 CSV 받기
      </ScreenAction>
      {download && <p>서버 CSV {download}</p>}
      <ScreenDialog
        open={dialog !== null}
        title={dialog === 'tc' ? '공유 원장 새 TC 고정 저장' : '공유 배부 원장 고정 저장'}
        onCancel={() => setDialog(null)}
      >
        <p>
          현재 선택의 고정 개정·미리보기 지문을 서버가 재확인합니다. 원천 비용과 이전 고정 결과를
          덮어쓰지 않습니다.
        </p>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => setDialog(null)}
        >
          공유 배부 저장 취소
        </ScreenAction>
        <ScreenAction
          unavailable={blocked || (dialog === 'ledger' ? !previewCurrent : !current || !tcPreview)}
          unavailableReason={
            blocked
              ? '요청을 처리하고 있습니다.'
              : dialog === 'ledger' && !previewCurrent
                ? '현재 입력과 일치하는 원장 미리보기가 필요합니다.'
                : dialog !== 'ledger' && !current
                  ? '현재 고정 원장을 먼저 조회하세요.'
                  : '제공 원가 미리보기를 먼저 확인하세요.'
          }
          onClick={() => void save()}
        >
          공유 배부 서버 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
