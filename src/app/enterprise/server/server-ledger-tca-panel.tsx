'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerProviderInputPanel } from './server-provider-input-panel'
import { ServerTcaLineageMount } from './server-tca-lineage-mount'
import { ServerPublicApiCandidatesPanel } from './server-public-api-candidates-panel'
import { useMemo, useState } from 'react'
import { useWorkspaceShellContext } from './server-workspace-shell-context'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { ServerLegacyPlanAdoptionPanel } from './server-legacy-plan-adoption-panel'
import type { ResultDocument3, ScenarioInput7 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ExportedFile } from '@/application/ports/result-exporter'
import {
  EnterpriseTcaLedgerApiClient,
  tcaServerLedgerDraft,
  type TcaServerLedger,
  type TcaServerLedgerDraft,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import {
  ServerTcaPanel,
  type ServerTcaFileReference,
} from '@/presentation/enterprise/server-tca-panel'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { TcaLedgerEditor } from '@/presentation/enterprise/tca-ledger-editor'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
const ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi),
  files = new EnterprisePostFileClient({ getToken: localSyntheticToken }),
  download = (path: string, body: unknown, signal?: AbortSignal) =>
    files.download(path, body, signal),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi, download)
export function ServerLedgerTcaPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [ledger, setLedger] = useState<TcaServerLedger | null>(null),
    [draft, setDraft] = useState<TcaServerLedgerDraft>(b.ledgerDraft),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [lineageRunId, setLineageRunId] = useState<string>(),
    [fixedLedger, setFixedLedger] = useState<TcaServerLedger | null>(null),
    [detailReadFailed, setDetailReadFailed] = useState(false),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [file, setFile] = useState<ExportedFile | null>(null),
    [fileReference, setFileReference] = useState<ServerTcaFileReference | null>(null),
    [requestedBasis, setRequestedBasis] = useState<
      TcaServerLedgerDraft['boundary']['recognitionBasis'] | null
    >(null)
  const command = useServerCommand(() => {
    setLedger(null)
    setFixedLedger(null)
    setView(null)
    setPreview(null)
    setFile(null)
  })
  const readFixedDetails = async (
    value: TcaEvaluationView,
    ledgerId: string | null,
    signal: AbortSignal,
  ) => {
    setFixedLedger(null)
    setDetailReadFailed(false)
    if (!value.document || !ledgerId) return
    try {
      const detail = await ledgers.read(
        scope,
        ledgerId,
        value.document.scenario.tca.ledgerRevisionId,
        signal,
      )
      signal.throwIfAborted()
      setFixedLedger(detail)
    } catch {
      signal.throwIfAborted()
      setDetailReadFailed(true)
    }
  }
  const load = async (signal: AbortSignal, restoreDraft = true) => {
    const id = serverRef('editableLedger'),
      runId = serverRef('tcaRun')
    if (id) {
      const l = await ledgers.read(scope, id, undefined, signal)
      signal.throwIfAborted()
      setLedger(l)
      if (restoreDraft) setDraft(tcaServerLedgerDraft(l))
    }
    if (runId) {
      const v = await tca.read(scope, runId, signal)
      signal.throwIfAborted()
      setView(v)
      setLineageRunId(v.runId)
      await readFixedDetails(v, id, signal)
    }
  }
  useServerInitialLoad(load, command.run)
  const basisController = useMemo(
    () => ({ busy: command.busy, onRequest: setRequestedBasis }),
    [command.busy],
  )
  useWorkspaceShellContext(
    b,
    basisController,
    ledger?.boundary ?? b.ledgerDraft.boundary,
    ledger?.boundary.period ?? b.ledgerDraft.boundary.period,
    undefined,
    ledger ?? undefined,
    view ?? undefined,
  )
  const scenario: ScenarioInput7 = {
    ...b.scenario,
    tca: {
      ...b.scenario.tca,
      ...(ledger
        ? {
            boundaryRevisionId: ledger.boundary.id,
            boundaryHash: ledger.boundary.payloadHash,
            ledgerRevisionId: ledger.revision.id,
            ledgerHash: ledger.revision.payloadHash,
          }
        : {}),
    },
  }
  return (
    <>
      <ServerPublicApiCandidatesPanel bootstrap={b} />
      <ServerProviderInputPanel
        scope={scope}
        period={ledger?.boundary.period ?? b.ledgerDraft.boundary.period}
        currency={ledger?.boundary.reportingCurrency ?? b.ledgerDraft.boundary.reportingCurrency}
        boundaryRevisionId={ledger?.boundary.id ?? b.scenario.tca.boundaryRevisionId}
        parentBusy={command.busy}
        onLedger={(saved) => {
          setLedger(saved)
          setDraft(tcaServerLedgerDraft(saved))
          setView(null)
          setFixedLedger(null)
          setPreview(null)
          setFile(null)
        }}
        onAccessFailure={() => {
          setLedger(null)
          setFixedLedger(null)
          setView(null)
          setPreview(null)
          setFile(null)
        }}
      />
      <ServerLegacyPlanAdoptionPanel scope={scope} />
      <ScreenDialog
        open={requestedBasis !== null}
        title="금액 기준 경계 개정 확인"
        onCancel={() => setRequestedBasis(null)}
      >
        <p>
          새 경계를 저장하고 TC를 다시 계산합니다. 이전 고정 결과는 원래 기준으로 보존합니다. 현금
          시점이나 인식 정책이 없으면 미확인으로 남습니다.
        </p>
        <ScreenAction onClick={() => setRequestedBasis(null)}>금액 기준 전환 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => {
            const basis = requestedBasis
            setRequestedBasis(null)
            if (!basis) return
            void command.run(async (signal) => {
              if (!ledger && serverRef('editableLedger'))
                throw new Error('HTTP 409 현재 원장 조회 후 기준을 전환해 주세요.')
              const next = { ...draft, boundary: { ...draft.boundary, recognitionBasis: basis } }
              const saved = await ledgers.save(
                scope,
                next,
                ledger,
                command.key('ledger-basis', { draft: next, revision: ledger?.revision.id }),
                signal,
              )
              signal.throwIfAborted()
              setLedger(saved)
              setDraft(tcaServerLedgerDraft(saved))
              setPreview(null)
              setFile(null)
              rememberServerRef('editableLedger', saved.ledgerId)
            })
          }}
        >
          금액 기준 새 경계 저장
        </ScreenAction>
      </ScreenDialog>
      <ScreenPanel title="서버 비용 가정 원장 편집">
        <ScreenNotice title="수동 가정 · 합성 원장">
          입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지
          않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
        </ScreenNotice>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <TcaLedgerEditor
          draft={draft}
          initial={b.ledgerDraft}
          busy={command.busy}
          onChange={(next) => {
            setDraft(next)
            setPreview(null)
            setFile(null)
          }}
          onSave={(next) =>
            void command.run(async (signal) => {
              if (!ledger && serverRef('editableLedger'))
                throw new Error('HTTP 409 현재 원장 조회 후 내 초안으로 새 개정을 저장해 주세요.')
              const saved = await ledgers.save(
                scope,
                next,
                ledger,
                command.key('ledger-save', { draft: next, revision: ledger?.revision.id }),
                signal,
              )
              signal.throwIfAborted()
              setLedger(saved)
              setDraft(tcaServerLedgerDraft(saved))
              setPreview(null)
              setFile(null)
              rememberServerRef('editableLedger', saved.ledgerId)
            })
          }
        />
        <ScreenAction
          unavailable={command.busy}
          unavailableReason="서버 요청을 처리 중입니다."
          onClick={() => void command.run((signal) => load(signal, false))}
        >
          현재 권한으로 비용 원장 다시 조회
        </ScreenAction>
        <ServerCommandRecovery
          error={command.error}
          errorDetails={command.errorDetails}
          busy={command.busy}
          onRead={() => void command.run((signal) => load(signal, false))}
          onRetry={() => void command.run((signal) => load(signal, false))}
          onRebase={() =>
            void command.run(async (signal) => {
              const id = serverRef('editableLedger')
              if (!id) throw new Error('현재 원장 식별자가 필요합니다.')
              const head = await ledgers.read(scope, id, undefined, signal)
              const saved = await ledgers.save(
                scope,
                draft,
                head,
                command.key('ledger-rebase', { draft, revision: head.revision.id }),
                signal,
              )
              signal.throwIfAborted()
              setLedger(saved)
              setDraft(tcaServerLedgerDraft(saved))
              setPreview(null)
              setFile(null)
            })
          }
          onCancel={() => {
            setDraft(ledger ? tcaServerLedgerDraft(ledger) : b.ledgerDraft)
            setPreview(null)
            setFile(null)
          }}
        />
        {ledger && (
          <p data-testid="editable-ledger-revision">
            원장 개정 {ledger.revision.id} · 세대 {ledger.generation} · 경계 {ledger.boundary.id} ·
            manual_assumption · 합성 의존
          </p>
        )}
      </ScreenPanel>
      {detailReadFailed && (
        <ScreenNotice warning title="고정 원장 상세 재조회 필요">
          고정 결과는 유지하며 상세는 현재 권한으로 다시 조회해야 합니다.
        </ScreenNotice>
      )}
      <ServerTcaPanel
        initial={scenario}
        ledger={ledger}
        fixedLedger={fixedLedger}
        outcomeContext={b.measurement.fields}
        view={view}
        preview={preview}
        file={file}
        fileReference={fileReference}
        busy={command.busy}
        fixedResult={
          <ServerTcaLineageMount
            scope={scope}
            initialRunId={lineageRunId}
            api={serverWorkspaceApi}
            download={download}
            parentBusy={command.busy}
            onProjection={(next) => {
              setView(next)
              setFixedLedger(null)
              setPreview(null)
              setFile(null)
              setDetailReadFailed(false)
              if (next) rememberServerRef('tcaRun', next.runId)
            }}
          />
        }
        exportBlockedReason={
          view?.document &&
          ledger &&
          view.document.result.recognitionBasis !== ledger.boundary.recognitionBasis
            ? '변경한 기준의 TC를 다시 미리보기·고정한 뒤 CSV를 받습니다. 과거 고정 결과는 원래 기준으로 보존합니다.'
            : undefined
        }
        actions={{
          invalidatePreview: () => {
            setPreview(null)
            setFile(null)
          },
          preview: (input) =>
            command.run(async (signal) => {
              const p = await tca.preview(scope, input, signal)
              signal.throwIfAborted()
              setPreview(p)
            }),
          freeze: (input, p) =>
            command.run(async (signal) => {
              const body = { scenario: input, previewFingerprint: p.fingerprint }
              const saved = await tca.freeze(
                scope,
                body,
                command.key('ledger-tca-freeze', body),
                signal,
              )
              const v = await tca.read(scope, saved.id, signal)
              signal.throwIfAborted()
              await readFixedDetails(v, ledger?.ledgerId ?? serverRef('editableLedger'), signal)
              rememberServerRef('tcaRun', saved.id)
              setView(v)
              setLineageRunId(v.runId)
              setPreview(null)
              setFile(null)
            }),
          read: (id) =>
            command.run(async (signal) => {
              setView(null)
              setFile(null)
              const v = await tca.read(scope, id, signal)
              signal.throwIfAborted()
              setView(v)
              setLineageRunId(v.runId)
              await readFixedDetails(v, ledger?.ledgerId ?? serverRef('editableLedger'), signal)
              rememberServerRef('tcaRun', v.runId)
            }),
          exportCsv: (projection) =>
            command.run(async (signal) => {
              if (!view) throw new Error('고정 TC 조회가 필요합니다.')
              setFile(null)
              const f = await tca.exportCsv(scope, view.runId, view.fingerprint, projection, signal)
              signal.throwIfAborted()
              setFileReference({ runId: view.runId, fingerprint: view.fingerprint, projection })
              setFile(f)
            }),
        }}
      />
    </>
  )
}
