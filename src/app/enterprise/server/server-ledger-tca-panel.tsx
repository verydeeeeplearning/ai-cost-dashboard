'use client'
import { useState } from 'react'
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
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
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
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi, (path, body, signal) =>
    files.download(path, body, signal),
  )
export function ServerLedgerTcaPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [ledger, setLedger] = useState<TcaServerLedger | null>(null),
    [draft, setDraft] = useState<TcaServerLedgerDraft>(b.ledgerDraft),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [file, setFile] = useState<ExportedFile | null>(null)
  const line = draft.lines[0]!,
    amount = line.originalAmount.status === 'calculated' ? line.originalAmount.value.amount : '',
    assumption = line.assumptions.join('\n')
  const command = useServerCommand(() => {
    setLedger(null)
    setView(null)
    setPreview(null)
    setFile(null)
  })
  const load = async (signal: AbortSignal) => {
    const id = serverRef('editableLedger'),
      runId = serverRef('tcaRun')
    if (id) {
      const l = await ledgers.read(scope, id, undefined, signal)
      signal.throwIfAborted()
      setLedger(l)
      setDraft(tcaServerLedgerDraft(l))
    }
    if (runId) {
      const v = await tca.read(scope, runId, signal)
      signal.throwIfAborted()
      setView(v)
    }
  }
  useServerInitialLoad(load, command.run)
  const edit = (next: Partial<typeof line>) => {
    setDraft({ ...draft, lines: [{ ...line, ...next }, ...draft.lines.slice(1)] })
    setPreview(null)
    setFile(null)
  }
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
      <ScreenPanel title="서버 비용 가정 원장 편집">
        <ScreenNotice title="수동 가정 · 합성 원장">
          입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지
          않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
        </ScreenNotice>
        {command.error && <p role="alert">{command.error}</p>}
        <label className={styles.form}>
          월간 API 비용 가정
          <input
            value={amount}
            onChange={(e) =>
              edit({
                originalAmount: e.target.value.trim()
                  ? {
                      status: 'calculated',
                      value: { amount: e.target.value, currency: draft.boundary.reportingCurrency },
                    }
                  : {
                      status: 'unknown',
                      reasonCode: 'AMOUNT_UNCONFIRMED',
                      missingFields: ['amount'],
                    },
              })
            }
          />
        </label>
        <label className={styles.form}>
          비용 가정 설명
          <textarea
            value={assumption}
            onChange={(e) =>
              edit({ assumptions: e.target.value.split('\n').filter((x) => x.trim()) })
            }
          />
        </label>
        <p>
          분류 {line.categoryId} · 담당 {line.ownerRole} · {draft.boundary.recognitionBasis} ·{' '}
          {draft.boundary.reportingCurrency} · 세금 {draft.boundary.taxPolicy}
        </p>
        <ScreenAction
          unavailable={command.busy || !!command.error || !assumption.trim()}
          unavailableReason="비용 가정 설명과 현재 처리 상태를 확인해 주세요."
          onClick={() =>
            void command.run(async (signal) => {
              const saved = await ledgers.save(
                scope,
                draft,
                ledger,
                command.key('ledger-save', { draft, revision: ledger?.revision.id }),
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
        >
          비용 가정 원장 개정 저장
        </ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason="서버 요청을 처리 중입니다."
          onClick={() => void command.run(load)}
        >
          현재 권한으로 비용 원장 다시 조회
        </ScreenAction>
        {ledger && (
          <p data-testid="editable-ledger-revision">
            원장 개정 {ledger.revision.id} · 세대 {ledger.generation} · 경계 {ledger.boundary.id} ·
            manual_assumption · 합성 의존
          </p>
        )}
      </ScreenPanel>
      <ServerTcaPanel
        initial={scenario}
        view={view}
        preview={preview}
        file={file}
        busy={command.busy}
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
              setView(v)
              setPreview(null)
              setFile(null)
              rememberServerRef('tcaRun', saved.id)
            }),
          read: (id) =>
            command.run(async (signal) => {
              setView(null)
              setFile(null)
              const v = await tca.read(scope, id, signal)
              signal.throwIfAborted()
              setView(v)
              rememberServerRef('tcaRun', v.runId)
            }),
          exportCsv: (projection) =>
            command.run(async (signal) => {
              if (!view) throw new Error('고정 TC 조회가 필요합니다.')
              setFile(null)
              const f = await tca.exportCsv(scope, view.runId, view.fingerprint, projection, signal)
              signal.throwIfAborted()
              setFile(f)
            }),
        }}
      />
    </>
  )
}
