'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  EnterpriseInvestmentApiClient,
  investmentServerDraft,
  type InvestmentServerView,
  type PortfolioServerPreview,
  type PortfolioServerEvaluation,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import {
  InvestmentFieldsEditor,
  type InvestmentDraft,
} from '@/presentation/enterprise/investment-fields-editor'
import { PortfolioResultDetail } from '@/presentation/enterprise/portfolio-result-detail'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import type { InvestmentAllocation } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import { downloadPresentationCsv } from './download-csv'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { ServerInvestmentWorkflowsPanel } from '../server/server-investment-workflows-panel'
import { InvestmentCommandOptionsApiClient } from '@/infrastructure/api-client/investment-command-options-api-client'
import type { InvestmentCommandOptions } from '@/application/enterprise/dtos/investment-command-options'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  rememberServerRef,
  serverRef,
  localSyntheticToken,
} from '../server/server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'

const files = new EnterprisePostFileClient({ getToken: localSyntheticToken })
const api = new EnterpriseInvestmentApiClient(serverWorkspaceApi, (path, body, signal) =>
  files.download(path, body, signal),
)
const workflows = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
const optionsApi = new InvestmentCommandOptionsApiClient(serverWorkspaceApi)
export function PresentationInvestmentEditor({
  scope,
  initial,
  serviceRevisionId,
  contracts = [],
  transitionAsOf,
  initialAllocation,
  fixedEvaluation,
  projectId,
}: {
  readonly scope: EnterpriseScope
  readonly initial: InvestmentServerView
  readonly serviceRevisionId: string
  readonly contracts?: readonly InvestmentServerView[]
  readonly transitionAsOf?: string
  readonly initialAllocation?: InvestmentAllocation
  readonly fixedEvaluation?: PortfolioServerEvaluation
  readonly projectId?: string
}) {
  const kind =
    'capacity' in initial.revision
      ? 'resource'
      : 'choices' in initial.revision
        ? 'portfolio'
        : 'contract'
  const [view, setView] = useState(initial),
    [ready, setReady] = useState(false),
    [draft, setDraft] = useState<InvestmentDraft>(investmentServerDraft(initial)),
    [preview, setPreview] = useState<PortfolioServerPreview | null>(null),
    [evaluation, setEvaluation] = useState<PortfolioServerEvaluation | null>(null),
    [dirty, setDirty] = useState(false),
    [message, setMessage] = useState('')
  const [selection, setSelection] =
    useState<Awaited<ReturnType<EnterpriseInvestmentWorkflowsApiClient['currentDecision']>>>(null)
  const [commandOptions, setCommandOptions] = useState<InvestmentCommandOptions | null>(null)
  const command = useServerCommand((error) => {
    if (
      !(error instanceof PlatformApiError) ||
      [401, 403, 404].includes(error.status) ||
      error.status >= 500
    )
      setReady(false)
    setPreview(null)
    setEvaluation(null)
  })
  usePresentationEditGuard(dirty, command.busy)
  const restore = (v: InvestmentServerView) => {
    setReady(true)
    setView(v)
    setDraft(investmentServerDraft(v))
    setDirty(false)
    setPreview(null)
    setEvaluation(null)
  }
  const read = async (signal: AbortSignal) => {
    const v = await api.read(scope, kind, initial.identity.id, undefined, signal)
    signal.throwIfAborted()
    restore(v)
    if (kind === 'portfolio') {
      const current = await workflows.currentDecision(scope, initial.identity.id, signal)
      signal.throwIfAborted()
      setSelection(current)
    }
    const id = serverRef('portfolioEvaluation') ?? fixedEvaluation?.id,
      fingerprint =
        serverRef('portfolioEvaluationFingerprint') ?? fixedEvaluation?.document.fingerprint
    if (kind === 'portfolio' && id && fingerprint) {
      const fixed = await api.readEvaluation(scope, initial.identity.id, id, fingerprint, signal)
      signal.throwIfAborted()
      if (fixed.portfolioRevisionId === v.revision.id) {
        const options = await optionsApi.read(
          scope,
          initial.identity.id,
          { id: fixed.id, fingerprint: fixed.document.fingerprint },
          signal,
        )
        signal.throwIfAborted()
        setEvaluation(fixed)
        setCommandOptions(options)
      }
    }
  }
  useServerInitialLoad(read, command.run)
  if (command.errorDetails?.status === 403 || command.errorDetails?.status === 404)
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction onClick={() => void command.run(read)}>현재 권한으로 다시 조회</ScreenAction>
      </>
    )
  return (
    <ScreenPanel
      title={
        kind === 'resource'
          ? '공유 자원 조건 변경'
          : kind === 'contract'
            ? '계약 조건 변경'
            : '투자 조합 변경'
      }
    >
      <ScreenNotice title="변경과 과거 기록">
        입력은 새 개정으로 저장합니다. 기존 사례의 고정 평가와 과거 개정은 유지됩니다. 저장과 계약
        체결·투자 승인·지급은 별도입니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(read)}
        onRetry={command.retry}
      />
      {message && <p role="status">{message}</p>}
      <fieldset disabled={command.busy || !ready} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <InvestmentFieldsEditor
          draft={draft}
          busy={command.busy || !ready}
          onChange={(v) => {
            setDraft(v)
            setDirty(true)
            setPreview(null)
            setEvaluation(null)
          }}
          candidateEditor={
            'choices' in draft ? (
              <fieldset>
                <legend>조합에 포함할 후보</legend>
                {draft.choices.map((c, i) => (
                  <label key={c.id} className={styles.form}>
                    <input
                      type="checkbox"
                      checked={draft.selectedChoiceIds.includes(c.id)}
                      disabled={command.busy}
                      onChange={(e) => {
                        setDraft({
                          ...draft,
                          selectedChoiceIds: e.target.checked
                            ? [...draft.selectedChoiceIds, c.id]
                            : draft.selectedChoiceIds.filter((id) => id !== c.id),
                        })
                        setDirty(true)
                        setPreview(null)
                        setEvaluation(null)
                      }}
                    />
                    {commandOptions?.portfolio.evaluation?.choices.find(
                      (choice) => choice.id === c.id,
                    )?.display.alternativeName ?? `후보 ${i + 1}`}{' '}
                    · {c.required ? '필수' : '선택'} · 규모 {c.scale}
                  </label>
                ))}
              </fieldset>
            ) : undefined
          }
        />
      </fieldset>
      <ScreenAction
        unavailable={command.busy || !ready || !dirty}
        unavailableReason="변경한 입력이 있어야 저장할 수 있습니다."
        onClick={() =>
          void command.run(async (signal) => {
            const next = await api.revise(
              scope,
              kind,
              view.identity.id,
              draft,
              view.revision.id,
              view.identity.generation,
              command.key('revision', { draft, revision: view.revision.id }),
              signal,
            )
            signal.throwIfAborted()
            restore(next)
            rememberServerRef(kind, next.identity.id)
            rememberServerRef(kind + 'Revision', next.revision.id)
            setMessage('변경한 조건을 새 개정으로 저장했습니다.')
          })
        }
      >
        조건 변경 저장
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || dirty}
        unavailableReason="저장하지 않은 입력은 먼저 저장하거나 취소하세요."
        onClick={() => void command.run(read)}
      >
        저장한 조건 다시 열기
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || !dirty}
        unavailableReason="취소할 변경 입력이 없습니다."
        onClick={() => {
          restore(view)
          setMessage('저장하지 않은 변경을 취소했습니다.')
        }}
      >
        변경 취소
      </ScreenAction>
      {'choices' in view.revision && (
        <>
          <ScreenAction
            unavailable={command.busy || dirty}
            unavailableReason="조건 저장을 마친 뒤 비교합니다."
            onClick={() =>
              void command.run(async (signal) => {
                const v = await api.preview(scope, view.identity.id, view.revision.id, signal)
                signal.throwIfAborted()
                setPreview(v)
                setEvaluation(null)
              })
            }
          >
            조합 비교 계산
          </ScreenAction>
          {preview && <PortfolioResultDetail document={preview} discloseInputOrigin={false} />}
          <ScreenAction
            unavailable={command.busy || dirty || !preview}
            unavailableReason="같은 저장 개정으로 비교한 뒤 평가를 고정합니다."
            onClick={() =>
              void command.run(async (signal) => {
                if (!preview) return
                const v = await api.freeze(
                  scope,
                  view.identity.id,
                  {
                    revisionId: view.revision.id,
                    expectedGeneration: view.identity.generation,
                    previewFingerprint: preview.fingerprint,
                  },
                  command.key('freeze', {
                    revision: view.revision.id,
                    fingerprint: preview.fingerprint,
                  }),
                  signal,
                )
                signal.throwIfAborted()
                setEvaluation(v)
                rememberServerRef('portfolioEvaluation', v.id)
                rememberServerRef('portfolioEvaluationFingerprint', v.document.fingerprint)
                setMessage('투자 조합 평가를 고정했습니다.')
              })
            }
          >
            조합 평가 고정
          </ScreenAction>
          {evaluation && (
            <>
              <PortfolioResultDetail document={evaluation.document} discloseInputOrigin={false} />
              <ScreenAction
                unavailable={command.busy || dirty || !ready}
                unavailableReason="현재 저장 평가와 같은 조합을 확인해 주세요."
                onClick={() =>
                  void command.run(async (signal) => {
                    const input = {
                      evaluationRunId: evaluation.id,
                      fingerprint: evaluation.document.fingerprint,
                      reason: '고정 평가의 비용·공수 조건을 검토했습니다.',
                      expectedCurrentDecisionId: selection?.id ?? null,
                      disposition: 'selected' as const,
                      followUpConditions: ['실행·지급·실현 성과는 별도로 확인합니다.'],
                    }
                    const saved = await api.select(
                      scope,
                      view.identity.id,
                      input,
                      command.key('portfolio-select', input),
                      signal,
                    )
                    signal.throwIfAborted()
                    setSelection(saved)
                  })
                }
              >
                고정 조합 선택 기록
              </ScreenAction>
              <ScreenAction
                unavailable={command.busy || dirty || !ready}
                unavailableReason="현재 권한으로 저장 평가를 확인한 뒤 내보냅니다."
                onClick={() =>
                  void command.run(async (signal) => {
                    const file = await api.exportCsv(
                      scope,
                      view.identity.id,
                      evaluation.id,
                      evaluation.document.fingerprint,
                      signal,
                    )
                    const fresh = await api.readEvaluation(
                      scope,
                      view.identity.id,
                      evaluation.id,
                      evaluation.document.fingerprint,
                      signal,
                    )
                    signal.throwIfAborted()
                    downloadPresentationCsv(file.fileName, fresh.document)
                  })
                }
              >
                저장한 조합 CSV 다운로드
              </ScreenAction>
            </>
          )}
        </>
      )}
      <ServerInvestmentWorkflowsPanel
        key={view.revision.id}
        bootstrap={{
          scenario: { tca: scope },
          operatingService: { revision: { id: serviceRevisionId } },
          contractChoices: [view, ...contracts.filter((c) => c.identity.id !== view.identity.id)],
          transitionAsOf,
          initialAllocation,
          projectId,
        }}
        view={view}
        kind={kind}
        parentBusy={command.busy || !ready || dirty}
        evaluation={evaluation}
        selection={selection}
        budgetTargets={commandOptions?.budgetTargets}
        onRevision={restore}
      />
    </ScreenPanel>
  )
}
