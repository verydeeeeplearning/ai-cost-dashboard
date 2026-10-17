'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { useEffect, useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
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
import { TcaLedgerEditor } from '@/presentation/enterprise/tca-ledger-editor'
import {
  ServerTcaPanel,
  type ServerTcaFileReference,
} from '@/presentation/enterprise/server-tca-panel'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
  rememberServerRef,
  serverRef,
} from '../server/server-workspace-session'
import { downloadPresentationCsv } from './download-csv'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'

const ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi),
  files = new EnterprisePostFileClient({ getToken: localSyntheticToken }),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi, (path, body, signal) =>
    files.download(path, body, signal),
  )
export function PresentationCostEditor({
  scope,
  initial,
  original,
  onRevision,
  onPendingChange,
}: {
  readonly scope: EnterpriseScope
  readonly initial: TcaServerLedger
  readonly original?: ScenarioInput7
  readonly onRevision?: (ledger: TcaServerLedger) => void
  readonly onPendingChange?: (pending: boolean) => void
}) {
  const [ledger, setLedger] = useState(initial),
    [draft, setDraft] = useState<TcaServerLedgerDraft>(tcaServerLedgerDraft(initial)),
    [ready, setReady] = useState(false),
    [dirty, setDirty] = useState(false),
    [preview, setPreview] = useState<ResultDocument3 | null>(null),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [file, setFile] = useState<ExportedFile | null>(null),
    [fileReference, setFileReference] = useState<ServerTcaFileReference | null>(null)
  const clear = (error?: unknown) => {
    if (
      !(error instanceof PlatformApiError) ||
      [401, 403, 404].includes(error.status) ||
      error.status >= 500
    )
      setReady(false)
    setPreview(null)
    setView(null)
    setFile(null)
    setFileReference(null)
  }
  const command = useServerCommand(clear)
  usePresentationEditGuard(dirty, command.busy)
  useEffect(() => {
    onPendingChange?.(command.busy || !ready || dirty)
  }, [onPendingChange, command.busy, ready, dirty])
  const load = async (signal: AbortSignal) => {
    const value = await ledgers.read(scope, initial.ledgerId, undefined, signal)
    signal.throwIfAborted()
    setLedger(value)
    setDraft(tcaServerLedgerDraft(value))
    setDirty(false)
    setReady(true)
    const id = serverRef('tcaRun')
    if (id) {
      const fixed = await tca.read(scope, id, signal)
      signal.throwIfAborted()
      if (
        !fixed.document ||
        fixed.document.scenario.tca.organizationId !== scope.organizationId ||
        fixed.document.scenario.tca.ledgerRevisionId !== value.revision.id
      )
        return
      setView(fixed)
    }
  }
  useServerInitialLoad(load, command.run)
  const scenario: ScenarioInput7 | null = original
    ? {
        ...original,
        tca: {
          ...original.tca,
          boundaryRevisionId: ledger.boundary.id,
          boundaryHash: ledger.boundary.payloadHash,
          ledgerRevisionId: ledger.revision.id,
          ledgerHash: ledger.revision.payloadHash,
        },
      }
    : null
  if (command.errorDetails?.status === 403 || command.errorDetails?.status === 404)
    return <ServerCommandErrorView error={command.error} details={command.errorDetails} />
  return (
    <>
      <ScreenPanel title="비용 입력 보완">
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ServerCommandRecovery
          error={command.error}
          errorDetails={command.errorDetails}
          busy={command.busy}
          onRead={() => void command.run(load)}
          onRetry={command.retry}
        />
        <fieldset disabled={command.busy || !ready} style={{ border: 0, padding: 0, minWidth: 0 }}>
          <TcaLedgerEditor
            draft={draft}
            initial={tcaServerLedgerDraft(ledger)}
            busy={command.busy || !ready}
            onChange={(value) => {
              setDraft(value)
              setDirty(true)
              setPreview(null)
              setView(null)
              setFile(null)
            }}
            onSave={(value) =>
              void command.run(async (signal) => {
                const saved = await ledgers.save(
                  scope,
                  value,
                  ledger,
                  command.key('cost-revision', { value, revision: ledger.revision.id }),
                  signal,
                )
                signal.throwIfAborted()
                setLedger(saved)
                setDraft(tcaServerLedgerDraft(saved))
                setDirty(false)
                setReady(true)
                setPreview(null)
                setView(null)
                setFile(null)
                onRevision?.(saved)
              })
            }
          />
        </fieldset>
      </ScreenPanel>
      {scenario && (
        <ServerTcaPanel
          key={ledger.revision.id}
          initial={scenario}
          ledger={ledger}
          fixedLedger={view ? ledger : null}
          busy={command.busy || !ready || dirty}
          view={view}
          preview={preview}
          file={file}
          fileReference={fileReference}
          actions={{
            invalidatePreview: () => {
              setPreview(null)
              setFile(null)
            },
            preview: (input) =>
              command.run(async (signal) => {
                const value = await tca.preview(scope, input, signal)
                signal.throwIfAborted()
                setPreview(value)
              }),
            freeze: (input, document) =>
              command.run(async (signal) => {
                const saved = await tca.freeze(
                  scope,
                  { scenario: input, previewFingerprint: document.fingerprint },
                  command.key('cost-freeze', { input, fingerprint: document.fingerprint }),
                  signal,
                )
                const fixed = await tca.read(scope, saved.id, signal)
                signal.throwIfAborted()
                setView(fixed)
                rememberServerRef('tcaRun', saved.id)
              }),
            read: (id) =>
              command.run(async (signal) => {
                const fixed = await tca.read(scope, id, signal)
                signal.throwIfAborted()
                setView(fixed)
              }),
            exportCsv: (projection) =>
              command.run(async (signal) => {
                if (!view) return
                const result = await tca.exportCsv(
                  scope,
                  view.runId,
                  view.fingerprint,
                  projection,
                  signal,
                )
                const fresh = await tca.read(scope, view.runId, signal)
                signal.throwIfAborted()
                if (
                  fresh.fingerprint !== view.fingerprint ||
                  fresh.access !== 'available' ||
                  !fresh.document
                )
                  throw new Error('현재 권한으로 같은 고정 결과를 확인할 수 없습니다.')
                const content = downloadPresentationCsv(result.fileName, fresh.document)
                setFile({ ...result, content })
                setFileReference({ runId: view.runId, fingerprint: view.fingerprint, projection })
              }),
          }}
        />
      )}
    </>
  )
}
