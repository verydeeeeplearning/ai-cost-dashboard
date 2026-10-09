'use client'
import { useState } from 'react'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { InvestmentAllocation } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import {
  EnterpriseSharedResourceLedgerApiClient,
  type SharedResourceLedgerPreview,
  type SharedResourceLedgerView,
} from '@/infrastructure/api-client/enterprise-shared-resource-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { SharedResourceAllocationDetail } from '@/presentation/enterprise/shared-resource-allocation-detail'
import { TcaResultDetail } from '@/presentation/enterprise/tca-result-detail'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  serverRef,
  rememberServerRef,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import { serverPersistentCommandKey } from './server-persistent-command-key'
import styles from '@/presentation/enterprise/screens.module.css'

const ledgers = new EnterpriseSharedResourceLedgerApiClient(serverWorkspaceApi),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi)
export function ServerSharedResourceLedgerPanel({
  bootstrap: b,
  allocation,
  poolId,
  parentBusy,
}: {
  readonly bootstrap: ServerWorkspaceBootstrap
  readonly allocation: InvestmentAllocation
  readonly poolId: string
  readonly parentBusy: boolean
}) {
  const scope = {
      organizationId: b.scenario.tca.organizationId,
      dataMode: b.scenario.tca.dataMode,
    },
    prefix = `shared-native:${scope.organizationId}:${poolId}`
  const [boundaryId, setBoundaryId] = useState(b.scenario.tca.boundaryRevisionId),
    [preview, setPreview] = useState<SharedResourceLedgerPreview | null>(null),
    [native, setNative] = useState<SharedResourceLedgerView | null>(null),
    [tcPreview, setTcPreview] = useState<ResultDocument3 | null>(null),
    [fixedTc, setFixedTc] = useState<TcaEvaluationView | null>(null),
    [dialog, setDialog] = useState<'ledger' | 'tc' | null>(null)
  const clear = () => {
    setPreview(null)
    setNative(null)
    setTcPreview(null)
    setFixedTc(null)
    setDialog(null)
  }
  const command = useServerCommand(clear),
    busy = parentBusy || command.busy
  const load = async (signal: AbortSignal) => {
    const ledgerId = serverRef(`${prefix}:ledger`),
      runId = serverRef(`${prefix}:tc`)
    const ledger = ledgerId ? await ledgers.read(scope, ledgerId, signal) : null
    const run = runId ? await tca.read(scope, runId, signal) : null
    signal.throwIfAborted()
    setNative(ledger)
    setFixedTc(run)
    setPreview(null)
    setTcPreview(null)
  }
  useServerInitialLoad(load, command.run)
  const currentPreview =
      preview?.allocation.allocationRevisionId === allocation.revision.id &&
      preview.boundary.id === boundaryId,
    currentNative =
      native?.allocation.allocationRevisionId === allocation.revision.id &&
      native.boundary.id === boundaryId,
    displayed = currentPreview ? preview : native
  const execute = () =>
    command.run(async (signal) => {
      if (dialog === 'ledger') {
        if (!preview || !currentPreview)
          throw new Error('선택한 배부·경계의 현재 미리보기가 필요합니다.')
        const body = {
            allocationRevisionId: allocation.revision.id,
            boundaryRevisionId: boundaryId,
            previewFingerprint: preview.previewFingerprint,
          },
          saved = await ledgers.save(
            scope,
            body,
            await serverPersistentCommandKey(`${prefix}:save`, body),
            signal,
          ),
          restored = await ledgers.read(scope, saved.revision.id, signal)
        signal.throwIfAborted()
        if (
          restored.revision.id !== saved.revision.id ||
          restored.allocation.allocationRevisionId !== body.allocationRevisionId ||
          restored.boundary.id !== body.boundaryRevisionId
        )
          throw new Error('선택한 고정 배부·경계와 서버 원장이 다릅니다.')
        setNative(restored)
        setPreview(null)
        setTcPreview(null)
        setFixedTc(null)
        rememberServerRef(`${prefix}:ledger`, restored.revision.id)
        if (!serverRef(`${prefix}:first-ledger`))
          rememberServerRef(`${prefix}:first-ledger`, restored.revision.id)
      } else if (dialog === 'tc') {
        if (
          !tcPreview ||
          !native ||
          !currentNative ||
          tcPreview.scenario.tca.ledgerRevisionId !== native.revision.id
        )
          throw new Error('현재 선택한 공유 원장의 새 TC 미리보기가 필요합니다.')
        const body = { scenario: tcPreview.scenario, previewFingerprint: tcPreview.fingerprint },
          saved = await tca.freeze(
            scope,
            body,
            await serverPersistentCommandKey(`${prefix}:tc-save`, body),
            signal,
          ),
          restored = await tca.read(scope, saved.id, signal)
        signal.throwIfAborted()
        setFixedTc(restored)
        setTcPreview(null)
        rememberServerRef(`${prefix}:tc`, saved.id)
      }
      setDialog(null)
    })
  return (
    <ScreenPanel title="공유 배부 원장·새 TC 고정">
      <ScreenNotice title="선택 업무의 배부 비용과 조직 원천을 구분합니다">
        서버가 고정 배부·업무·기간·현재 이용권을 대조합니다. 다른 업무 배부와 미배분을 선택 업무의
        비용에 더하지 않습니다. 부분 비용과 실현 성과 미확인은 유지합니다.
      </ScreenNotice>
      {command.error && <p role="alert">{command.error}</p>}
      <label className={styles.form}>
        공유 원장 대상 비용 경계 고정 개정 ID
        <input
          aria-label="공유 원장 대상 비용 경계 고정 개정 ID"
          value={boundaryId}
          disabled={busy}
          onChange={(event) => {
            setBoundaryId(event.target.value)
            setPreview(null)
            setTcPreview(null)
          }}
        />
      </label>
      <ScreenAction
        unavailable={busy || !boundaryId}
        onClick={() =>
          void command.run(async (signal) => {
            setPreview(null)
            setTcPreview(null)
            const value = await ledgers.preview(
              scope,
              { allocationRevisionId: allocation.revision.id, boundaryRevisionId: boundaryId },
              signal,
            )
            signal.throwIfAborted()
            setPreview(value)
          })
        }
      >
        공유 배부 native 원장 미리보기
      </ScreenAction>
      <ScreenAction unavailable={busy || !currentPreview} onClick={() => setDialog('ledger')}>
        공유 배부 native 원장 고정 확인
      </ScreenAction>
      <ScreenAction unavailable={busy} onClick={() => void command.run(load)}>
        공유 native 고정 결과 현재 조회
      </ScreenAction>
      {command.error && (
        <ScreenAction unavailable={busy} onClick={command.retry}>
          같은 공유 native 요청 재시도
        </ScreenAction>
      )}
      {displayed && (
        <SharedResourceAllocationDetail
          sourceRevisionId={displayed.allocation.poolRevisionId}
          allocationRevisionId={displayed.allocation.allocationRevisionId}
          original={displayed.allocation.original}
          unallocated={displayed.allocation.unallocated}
          rows={displayed.allocation.allocations}
          capacityStatus={displayed.allocation.capacityStatus}
        />
      )}
      {native && (
        <p data-testid="shared-native-ledger">
          고정 공유 원장 {native.revision.id} · hash {native.revision.payloadHash} · 배부{' '}
          {native.allocation.allocationRevisionId} · 대상 업무{' '}
          {native.boundary.target.type === 'service'
            ? native.boundary.target.serviceRevisionId
            : '미확인'}{' '}
          ·{' '}
          {currentNative
            ? '현재 선택 배부'
            : '과거 고정 배부 · 새 TC는 현재 선택 배부를 저장한 뒤 실행합니다.'}
        </p>
      )}
      <ScreenAction
        unavailable={busy || !currentNative}
        onClick={() =>
          void command.run(async (signal) => {
            if (!native || !currentNative) throw new Error('선택한 배부 원장을 고정해 주세요.')
            setTcPreview(null)
            setFixedTc(null)
            const fresh = await ledgers.read(scope, native.revision.id, signal),
              scenario = {
                ...b.scenario,
                tca: {
                  ...b.scenario.tca,
                  ...scope,
                  boundaryRevisionId: fresh.boundary.id,
                  boundaryHash: fresh.boundary.payloadHash,
                  ledgerRevisionId: fresh.revision.id,
                  ledgerHash: fresh.revision.payloadHash,
                  outcomeDefinitionRevisionId: null,
                  outcome: { status: 'unknown' as const, reasonCode: 'OUTCOME_NOT_MEASURED' },
                },
              },
              value = await tca.preview(scope, scenario, signal)
            signal.throwIfAborted()
            setNative(fresh)
            setTcPreview(value)
          })
        }
      >
        공유 native 원장의 새 TC 미리보기
      </ScreenAction>
      <ScreenAction
        unavailable={busy || !tcPreview || !currentNative}
        onClick={() => setDialog('tc')}
      >
        공유 native TC 고정 확인
      </ScreenAction>
      {tcPreview && <TcaResultDetail document={tcPreview} preview />}
      {fixedTc && (
        <div data-testid="shared-native-tc">
          <p>
            고정 공유 TC {fixedTc.runId} · fingerprint {fixedTc.fingerprint}
          </p>
          {fixedTc.document ? (
            <TcaResultDetail document={fixedTc.document} />
          ) : (
            <p>현재 읽기 제한 · {fixedTc.restrictionCodes.join(' / ')}</p>
          )}
        </div>
      )}
      <ScreenAction
        unavailable={busy}
        onClick={() =>
          void command.run(async (signal) => {
            const id = serverRef(`${prefix}:first-ledger`)
            if (!id) throw new Error('이전 고정 공유 원장이 필요합니다.')
            const old = await ledgers.read(scope, id, signal)
            signal.throwIfAborted()
            setNative(old)
            setPreview(null)
            setTcPreview(null)
            setFixedTc(null)
          })
        }
      >
        이전 고정 공유 원장 조회
      </ScreenAction>
      {dialog && (
        <ScreenDialog
          open
          title={dialog === 'ledger' ? '공유 배부 원장 고정' : '공유 native TC 고정'}
          onCancel={() => {
            if (!command.busy) setDialog(null)
          }}
        >
          <p>
            선택 배부 {allocation.revision.id} · 비용 경계 {boundaryId}를 고정합니다. 기존 결과는
            보존합니다.
          </p>
          <ScreenAction unavailable={busy} onClick={() => void execute()}>
            확인하여 고정
          </ScreenAction>
          <ScreenAction unavailable={command.busy} onClick={() => setDialog(null)}>
            취소
          </ScreenAction>
        </ScreenDialog>
      )}
    </ScreenPanel>
  )
}
