'use client'
import { ServerReadableState } from '@/presentation/enterprise/server-readable-state'
import { ServerProjectBudgetPanel } from './server-project-budget-panel'
import { useWorkspaceShellContext } from './server-workspace-shell-context'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { EnterprisePostFileClient } from '@/infrastructure/api-client/enterprise-post-file-client'
import { useEffect, useRef, useState } from 'react'
import {
  EnterpriseInvestmentApiClient,
  investmentServerDraft,
  type InvestmentServerView,
  type PortfolioServerPreview,
  type PortfolioServerEvaluation,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  localSyntheticToken,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ServerInvestmentWorkflowsPanel } from './server-investment-workflows-panel'
import { PortfolioResultDetail } from '@/presentation/enterprise/portfolio-result-detail'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
import {
  InvestmentFieldsEditor,
  type InvestmentDraft,
} from '@/presentation/enterprise/investment-fields-editor'
import { EnterpriseInvestmentWorkflowsApiClient } from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import { PortfolioChoiceEditor } from './portfolio-choice-editor'
import {
  portfolioChoiceDraft,
  portfolioChoiceFromDraft,
  type PortfolioChoiceDraft,
  type PortfolioChoiceDisplay,
} from '@/presentation/enterprise/portfolio-choice-draft'
import {
  ServerCommandErrorView,
  type ServerCommandErrorDetails,
} from '@/presentation/enterprise/server-command-error-view'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
const files = new EnterprisePostFileClient({ getToken: localSyntheticToken }),
  workflows = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi),
  api = new EnterpriseInvestmentApiClient(serverWorkspaceApi, (path, body, signal) =>
    files.download(path, body, signal),
  )
interface KnownInvestmentReceipt {
  readonly identityId: string
  readonly revisionId: string
  readonly generation: number
  readonly editEpoch: number
}
export function ServerInvestmentPanel({
  bootstrap: b,
  kind,
  sessionKey = b.scenarioRevisionId,
  onDirtyChange,
}: {
  bootstrap: ServerWorkspaceBootstrap
  kind: 'resource' | 'contract' | 'portfolio'
  sessionKey?: string
  onDirtyChange?: (dirty: boolean) => void
}) {
  return (
    <InvestmentPanel
      key={`${b.scenario.tca.organizationId}:${b.scenario.tca.dataMode}:${sessionKey}:${kind}`}
      bootstrap={b}
      kind={kind}
      sessionKey={sessionKey}
      onDirtyChange={onDirtyChange}
    />
  )
}
function InvestmentPanel({
  bootstrap: b,
  kind,
  sessionKey,
  onDirtyChange,
}: {
  bootstrap: ServerWorkspaceBootstrap
  kind: 'resource' | 'contract' | 'portfolio'
  sessionKey: string
  onDirtyChange?: (dirty: boolean) => void
}) {
  const scope = b.scenario.tca,
    initial =
      kind === 'resource'
        ? b.resourceFields
        : kind === 'contract'
          ? b.contractFields
          : b.portfolioFields,
    [name, setName] = useState(initial.name),
    [draft, setDraft] = useState<InvestmentDraft>(initial),
    [choices, setChoices] = useState<readonly PortfolioChoiceDraft[]>(
      kind === 'portfolio'
        ? b.portfolioFields.choices.map((row) =>
            portfolioChoiceDraft(row, b.portfolioFields.selectedChoiceIds.includes(row.id)),
          )
        : [],
    ),
    [dirty, setDirty] = useState(false),
    [recovery, setRecovery] = useState<
      'none' | 'input' | 'conflict' | 'uncertain' | 'denied' | 'read' | 'hydration'
    >('none'),
    [knownReceipt, setKnownReceipt] = useState<KnownInvestmentReceipt | null>(null),
    [latest, setLatest] = useState<InvestmentServerView | null>(null),
    [choiceGeneration, setChoiceGeneration] = useState(0),
    [choiceDeniedDetails, setChoiceDeniedDetails] = useState<ServerCommandErrorDetails | null>(
      null,
    ),
    [view, setView] = useState<InvestmentServerView | null>(null),
    [preview, setPreview] = useState<PortfolioServerPreview | null>(null),
    [evaluation, setEvaluation] = useState<PortfolioServerEvaluation | null>(null),
    [selection, setSelection] =
      useState<Awaited<ReturnType<EnterpriseInvestmentWorkflowsApiClient['currentDecision']>>>(
        null,
      ),
    [confirm, setConfirm] = useState(false),
    [file, setFile] = useState<ExportedFile | null>(null)
  const epoch = useRef(0)
  const securityEpoch = useRef(0)
  const lastOperation = useRef<'read' | 'write' | 'compare' | 'hydrate'>('read')
  const dirtyCallback = useRef(onDirtyChange)
  useEffect(() => {
    dirtyCallback.current = onDirtyChange
  }, [onDirtyChange])
  useEffect(() => {
    dirtyCallback.current?.(dirty)
  }, [dirty])
  useEffect(() => () => dirtyCallback.current?.(false), [])
  const edited = () => {
    ++epoch.current
    setDirty(true)
    setPreview(null)
    setConfirm(false)
    setFile(null)
    if (recovery === 'input') setRecovery('none')
  }
  const restoreChoices = (r: InvestmentServerView) => {
    if (!('choices' in r.revision)) return
    const revision = r.revision
    const displays =
      'choiceDisplays' in r && Array.isArray(r.choiceDisplays)
        ? (r.choiceDisplays as readonly PortfolioChoiceDisplay[])
        : []
    setChoices(
      revision.choices.map((row) => {
        const display = displays.find((item) => item.choiceId === row.id)
        return portfolioChoiceDraft(row, revision.selectedChoiceIds.includes(row.id), display)
      }),
    )
  }
  const command = useServerCommand((failure?: unknown) => {
    setFile(null)
    setPreview(null)
    setConfirm(false)
    const denied =
      failure instanceof PlatformApiError && (failure.status === 401 || failure.status === 403)
    if (!denied && lastOperation.current === 'hydrate') {
      setRecovery((old) => (old === 'denied' ? 'denied' : 'hydration'))
      return
    }
    if (!denied && lastOperation.current === 'compare') {
      setRecovery((old) => (old === 'denied' ? 'denied' : 'conflict'))
      setLatest(null)
      return
    }
    if (failure instanceof PlatformApiError && failure.status === 409) {
      setRecovery((old) => (old === 'denied' ? 'denied' : 'conflict'))
      setLatest(null)
      return
    }
    if (failure instanceof PlatformApiError && (failure.status === 400 || failure.status === 422)) {
      setRecovery((old) => (old === 'denied' ? 'denied' : 'input'))
      return
    }
    if (!(
      failure instanceof PlatformApiError &&
      (failure.status === 401 || failure.status === 403)
    )) {
      const next =
        lastOperation.current === 'write' &&
        (failure instanceof TypeError ||
          (failure instanceof PlatformApiError && failure.status >= 500))
          ? 'uncertain'
          : 'read'
      setRecovery((old) => (old === 'denied' ? 'denied' : next))
      return
    }
    setRecovery('denied')
    ++securityEpoch.current
    setChoiceDeniedDetails(null)
    setView(null)
    setLatest(null)
    setEvaluation(null)
    setSelection(null)
    setName('')
    setChoices((rows) =>
      rows.map((row) => ({
        ...row,
        caseId: null,
        reference: null,
        original: null,
        originalAuthorized: false,
        alternativeRevisionId: null,
        frozenCaseName: undefined,
        frozenAlternativeName: undefined,
      })),
    )
  })
  const runWrite = (work: (signal: AbortSignal, expectedEpoch: number) => Promise<void>) => {
    const expectedEpoch = epoch.current
    lastOperation.current = 'write'
    return command.run((signal) => work(signal, expectedEpoch))
  }
  const hydrateSavedRevision = async (receipt: KnownInvestmentReceipt, signal: AbortSignal) => {
    lastOperation.current = 'hydrate'
    const expectedSecurityEpoch = securityEpoch.current
    const requestedEditEpoch = epoch.current
    const confirmingAccess = recovery === 'denied'
    const r = await api.read(scope, kind, receipt.identityId, receipt.revisionId, signal)
    signal.throwIfAborted()
    if (expectedSecurityEpoch !== securityEpoch.current) return
    if (r.identity.id !== receipt.identityId || r.revision.id !== receipt.revisionId)
      throw new TypeError('저장 결과 조회 문맥 불일치')
    setView(r)
    if (
      receipt.editEpoch === epoch.current ||
      (confirmingAccess && requestedEditEpoch === epoch.current)
    ) {
      setName(r.revision.name)
      setDraft(investmentServerDraft(r))
      restoreChoices(r)
      setDirty(false)
    } else {
      setDirty(true)
    }
    setRecovery('none')
    setKnownReceipt(null)
    setChoiceDeniedDetails(null)
    setPreview(null)
    setEvaluation(null)
    setSelection(null)
    setFile(null)
    setConfirm(false)
    setChoiceGeneration((value) => value + 1)
  }
  const load = async (signal: AbortSignal) => {
    if (knownReceipt) {
      await hydrateSavedRevision(knownReceipt, signal)
      return
    }
    lastOperation.current = 'read'
    const expectedEpoch = epoch.current
    const id = serverRef(kind)
    if (!id) {
      if (recovery !== 'denied') return
      const value = await new EnterpriseDecisionApiClient(serverWorkspaceApi).list(scope, {
        limit: 1,
        signal,
      })
      signal.throwIfAborted()
      if (expectedEpoch !== epoch.current) return
      if (
        value.items.some(
          (row) =>
            row.decisionCase.organizationId !== scope.organizationId ||
            row.decisionCase.dataMode !== scope.dataMode,
        )
      )
        throw new TypeError('조회 문맥 불일치')
      setRecovery('none')
      setChoiceDeniedDetails(null)
      setChoiceGeneration((version) => version + 1)
      return
    }
    if (id) {
      const r = await api.read(scope, kind, id, undefined, signal)
      signal.throwIfAborted()
      if (expectedEpoch !== epoch.current) return
      setView(r)
      setName(r.revision.name)
      setDraft(investmentServerDraft(r))
      restoreChoices(r)
      setDirty(false)
      setRecovery('none')
      setChoiceDeniedDetails(null)
      setChoiceGeneration((value) => value + 1)
      if (kind === 'portfolio') {
        const run = serverRef('portfolioRun')
        if (run) {
          const fingerprint = serverRef('portfolioFingerprint')
          if (!fingerprint) throw new Error('고정 평가 지문이 필요합니다.')
          const e = await api.readEvaluation(scope, id, run, fingerprint, signal)
          signal.throwIfAborted()
          if (expectedEpoch !== epoch.current) return
          setEvaluation(e)
          const currentSelection = await workflows.currentDecision(scope, id, signal)
          signal.throwIfAborted()
          if (expectedEpoch === epoch.current) setSelection(currentSelection)
        }
      }
    }
  }
  useServerInitialLoad(load, command.run)
  useWorkspaceShellContext(b)
  const save = () => {
    const expectedEpoch = epoch.current
    lastOperation.current = 'write'
    return command.run(async (signal) => {
      const converted = choices.map((row) => portfolioChoiceFromDraft(row))
      if (kind === 'portfolio' && converted.some((row) => !row)) return
      const fields = {
          ...draft,
          name,
          ...(kind === 'portfolio'
            ? {
                choices: converted.filter((row) => row !== null),
                selectedChoiceIds: choices.filter((row) => row.selected).map((row) => row.id),
              }
            : {}),
        },
        key = command.key(`${kind}-save`, { fields, revision: view?.revision.id })
      let r: InvestmentServerView
      if (view)
        r = await api.revise(
          scope,
          kind,
          view.identity.id,
          fields,
          view.revision.id,
          view.identity.generation,
          key,
          signal,
        )
      else if (kind === 'resource')
        r = await api.create(scope, kind, fields as typeof b.resourceFields, key, signal)
      else if (kind === 'contract')
        r = await api.create(scope, kind, fields as typeof b.contractFields, key, signal)
      else r = await api.create(scope, kind, fields as typeof b.portfolioFields, key, signal)
      signal.throwIfAborted()
      rememberServerRef(kind, r.identity.id)
      if (kind === 'portfolio') {
        const receipt = {
          identityId: r.identity.id,
          revisionId: r.revision.id,
          generation: r.identity.generation,
          editEpoch: expectedEpoch,
        }
        setKnownReceipt(receipt)
        setRecovery((old) => (old === 'denied' ? 'denied' : 'hydration'))
        await hydrateSavedRevision(receipt, signal)
        return
      }
      if (expectedEpoch !== epoch.current) return
      setView(r)
      setFile(null)
      setPreview(null)
      setEvaluation(null)
      setSelection(null)
      setConfirm(false)
      setDirty(false)
      setRecovery('none')
      restoreChoices(r)
    })
  }
  const locked =
    command.busy || recovery === 'uncertain' || recovery === 'denied' || recovery === 'hydration'
  const blocked =
    recovery === 'conflict' ||
    recovery === 'uncertain' ||
    recovery === 'denied' ||
    recovery === 'read' ||
    recovery === 'input' ||
    recovery === 'hydration'
  const denyChoiceScope = (details: ServerCommandErrorDetails | null) => {
    ++epoch.current
    ++securityEpoch.current
    setRecovery('denied')
    setChoiceDeniedDetails(details)
    setName('')
    setView(null)
    setLatest(null)
    setPreview(null)
    setEvaluation(null)
    setSelection(null)
    setFile(null)
    setConfirm(false)
  }
  const compareLatest = () => {
    const expectedEpoch = epoch.current
    lastOperation.current = 'compare'
    return command.run(async (signal) => {
      if (!view) return
      const value = await api.read(scope, kind, view.identity.id, undefined, signal)
      signal.throwIfAborted()
      if (expectedEpoch !== epoch.current) return
      setLatest(value)
    })
  }
  return (
    <ScreenPanel
      title={
        kind === 'resource'
          ? '서버 공유 자원'
          : kind === 'contract'
            ? '서버 계약 조건'
            : '서버 투자 조합'
      }
    >
      <ScreenNotice title="합성 가정 · 서버 고정 개정">
        {kind === 'contract'
          ? '가정 계약을 체결·확정 지급으로 표시하지 않습니다.'
          : kind === 'resource'
            ? '미확인 원천 비용과 가용량을 0으로 확정하지 않습니다.'
            : '고정 대안 평가를 참조합니다. 선택은 승인·예산 연결과 별도입니다.'}
      </ScreenNotice>
      <ServerCommandErrorView
        error={
          recovery === 'none'
            ? ''
            : recovery === 'hydration'
              ? '개정 저장 응답을 받았지만 표시 자료를 조회하지 못했습니다. 저장된 개정 자료를 다시 조회하세요.'
              : command.error ||
                (recovery === 'denied'
                  ? '현재 권한으로 후보 자료를 확인할 수 없습니다. 조회 권한을 다시 확인하세요.'
                  : '')
        }
        details={
          recovery === 'denied'
            ? (choiceDeniedDetails ?? command.errorDetails)
            : command.errorDetails
        }
      />
      {recovery === 'denied' && (
        <p role="alert">
          현재 조회 권한을 다시 확인하기 전까지 이전 자료와 후보 선택을 표시하지 않습니다.
        </p>
      )}
      {recovery === 'hydration' && knownReceipt && (
        <>
          <p role="status">
            개정 저장 응답을 받았습니다. 입력을 잠그고 저장된 대상의 자료 조회만 다시 확인합니다.
          </p>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason="저장된 개정 자료를 조회하고 있습니다."
            onClick={() => void command.run((signal) => hydrateSavedRevision(knownReceipt, signal))}
          >
            저장된 개정 자료 다시 조회
          </ScreenAction>
        </>
      )}
      {recovery === 'uncertain' && (
        <>
          <p role="status">
            저장 결과를 확인하지 못했습니다. 입력을 잠그고 원래 본문과 같은 요청 키로 결과를 다시
            확인합니다.
          </p>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason="같은 요청의 결과를 확인하고 있습니다."
            onClick={() => {
              lastOperation.current = 'write'
              command.retry()
            }}
          >
            같은 요청으로 결과 다시 확인
          </ScreenAction>
        </>
      )}
      {recovery === 'conflict' && (
        <>
          <p>현재 초안을 유지했습니다. 최신 개정을 비교한 뒤 저장 기준을 명시적으로 선택하세요.</p>
          <ScreenAction
            unavailable={command.busy || !view}
            unavailableReason="최신 개정 조회를 처리하고 있습니다."
            onClick={() => void compareLatest()}
          >
            최신 개정과 비교
          </ScreenAction>
          {latest && (
            <>
              <p>
                최신 개정: {latest.revision.name} · 개정 {latest.revision.id} · 세대{' '}
                {latest.identity.generation}
              </p>
              <details>
                <summary>최신 개정 내용 확인</summary>
                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {JSON.stringify(investmentServerDraft(latest), null, 2)}
                </pre>
              </details>
              <ScreenAction
                unavailable={command.busy}
                unavailableReason="최신 개정 조회를 처리하고 있습니다."
                onClick={() => {
                  setView(latest)
                  setLatest(null)
                  setRecovery('none')
                  setDirty(true)
                }}
              >
                최신 개정 기준으로 계속 편집
              </ScreenAction>
            </>
          )}
        </>
      )}
      <label className={styles.form}>
        {kind === 'resource' ? '자원 이름' : kind === 'contract' ? '계약 이름' : '조합 이름'}
        <input
          disabled={locked}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            edited()
          }}
        />
      </label>
      {recovery !== 'denied' && (
        <fieldset disabled={locked} style={{ border: 0, padding: 0, minWidth: 0 }}>
          <InvestmentFieldsEditor
            draft={draft}
            busy={command.busy}
            candidateEditor={
              kind === 'portfolio' ? (
                <PortfolioChoiceEditor
                  key={choiceGeneration}
                  scope={scope}
                  sessionKey={sessionKey}
                  choices={choices}
                  constraints={'constraints' in draft ? draft.constraints : []}
                  startsAt={b.portfolioFields.period.start}
                  busy={command.busy}
                  onAccessDenied={denyChoiceScope}
                  onChange={(next) => {
                    setChoices(next)
                    edited()
                  }}
                />
              ) : undefined
            }
            onChange={(next) => {
              setDraft(next)
              edited()
            }}
          />
        </fieldset>
      )}
      <ScreenAction
        unavailableReason={
          command.busy
            ? '개정을 저장하고 있습니다.'
            : recovery === 'hydration'
              ? '저장된 개정 자료를 먼저 다시 조회하세요.'
              : recovery === 'uncertain'
                ? '같은 요청으로 결과를 먼저 다시 확인하세요.'
                : recovery === 'conflict'
                  ? '최신 개정과 비교한 뒤 저장 기준을 선택하세요.'
                  : recovery === 'input'
                    ? '입력 오류를 수정하면 새 요청으로 저장할 수 있습니다.'
                    : !name.trim()
                      ? '이름을 입력하세요.'
                      : kind === 'portfolio' &&
                          choices.some((row) => !portfolioChoiceFromDraft(row))
                        ? '각 후보의 고정 평가·대안과 연결 자원 참조를 확인하세요.'
                        : '현재 권한으로 다시 조회한 뒤 저장하세요.'
        }
        unavailable={
          command.busy ||
          blocked ||
          !name.trim() ||
          (kind === 'portfolio' && choices.some((row) => !portfolioChoiceFromDraft(row)))
        }
        onClick={() => void save()}
      >
        서버 {kind === 'resource' ? '자원' : kind === 'contract' ? '계약' : '조합'} 개정 저장
      </ScreenAction>
      <ScreenAction
        unavailableReason={
          recovery === 'uncertain'
            ? '미확정 저장 요청의 결과를 먼저 다시 확인하세요.'
            : recovery === 'conflict'
              ? '최신 개정과 비교하는 행동으로 초안을 유지하세요.'
              : recovery === 'hydration'
                ? '저장된 개정 자료 다시 조회로 같은 고정 대상을 확인하세요.'
                : '자료를 처리하고 있습니다. 처리가 끝나면 다시 조회할 수 있습니다.'
        }
        unavailable={
          command.busy ||
          recovery === 'uncertain' ||
          recovery === 'conflict' ||
          recovery === 'hydration'
        }
        onClick={() => void command.run(load)}
      >
        현재 권한으로 {kind === 'resource' ? '자원' : kind === 'contract' ? '계약' : '조합'} 다시
        조회
      </ScreenAction>
      {view && (
        <p data-testid="investment-revision">
          고정 개정 {view.revision.id} · 세대 {view.identity.generation} · {view.revision.name}
        </p>
      )}
      {kind === 'contract' && view && 'termination' in view.revision && (
        <div>
          상태 <ServerReadableState kind="contract" value={view.revision.status} /> · 해지{' '}
          {view.revision.termination} · 고정 지급 사건 {view.revision.paymentEvents.length}건
        </div>
      )}
      {kind === 'resource' && view && 'capacity' in view.revision && (
        <p>
          가용량 {view.revision.capacity?.value ?? '미확인'} · 원천 비용{' '}
          {view.revision.costLines.length}행
        </p>
      )}
      {view && (
        <ServerInvestmentWorkflowsPanel
          parentBusy={command.busy || dirty || blocked}
          bootstrap={{ ...b, ledgerScenario: b.scenario }}
          view={view}
          kind={kind}
          evaluation={evaluation}
          selection={selection}
          onRevision={(next) => {
            setView(next)
            setDraft(investmentServerDraft(next))
            setPreview(null)
            setEvaluation(null)
            setSelection(null)
            setFile(null)
            setConfirm(false)
            setDirty(false)
            restoreChoices(next)
          }}
        />
      )}
      {kind === 'portfolio' && (
        <>
          <ServerProjectBudgetPanel projectId={b.projectId} />
          <ScreenAction
            unavailableReason={
              command.busy
                ? '조합 작업을 처리하고 있습니다.'
                : dirty
                  ? '변경한 조합 개정을 먼저 저장하세요.'
                  : '조합 개정을 먼저 저장하세요.'
            }
            unavailable={command.busy || !view || dirty || blocked}
            onClick={() =>
              void command.run(async (signal) => {
                if (!view) return
                lastOperation.current = 'read'
                const expectedEpoch = epoch.current
                const p = await api.preview(scope, view.identity.id, view.revision.id, signal)
                signal.throwIfAborted()
                if (expectedEpoch !== epoch.current) return
                setPreview(p)
              })
            }
          >
            서버 조합 미리보기
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '조합 작업을 처리하고 있습니다.'
                : dirty
                  ? '변경한 조합을 저장하고 다시 미리보세요.'
                  : '저장한 조합의 미리보기를 먼저 확인하세요.'
            }
            unavailable={command.busy || !preview || !view || dirty || blocked}
            onClick={() => setConfirm(true)}
          >
            서버 조합 고정 저장
          </ScreenAction>
          {preview && (
            <>
              <p>미리보기 지문 {preview.fingerprint} · 고정 전</p>
              <PortfolioResultDetail document={preview} preview />
            </>
          )}
          {evaluation && (
            <section aria-label={dirty ? '이전 저장 평가' : '저장 평가'}>
              <h3>{dirty ? '이전 저장 평가' : '저장 평가'}</h3>
              <p>
                평가 {evaluation.id} · 기간 {evaluation.document.result.inputManifest.period.start}{' '}
                ~ {evaluation.document.result.inputManifest.period.end}
              </p>
              <PortfolioResultDetail document={evaluation.document} />
            </section>
          )}
          {evaluation && (
            <p data-testid="portfolio-fingerprint">
              고정 평가 {evaluation.id} · 지문 {evaluation.document.fingerprint}
            </p>
          )}
          <ScreenAction
            unavailableReason={
              command.busy
                ? '조합 작업을 처리하고 있습니다.'
                : dirty
                  ? '변경한 조합을 저장하고 새 평가를 고정하세요.'
                  : '조합 평가를 먼저 고정하세요.'
            }
            unavailable={command.busy || !evaluation || !view || dirty || blocked}
            onClick={() =>
              void runWrite(async (signal, expectedEpoch) => {
                if (!evaluation || !view) return
                const input = {
                  evaluationRunId: evaluation.id,
                  fingerprint: evaluation.document.fingerprint,
                  reason: '합성 가정 선택 · 비용·품질 조건 추가 검증',
                  expectedCurrentDecisionId: selection?.id ?? null,
                  disposition: 'selected' as const,
                  followUpConditions: ['완전 비용·품질 근거 확인 전 승인 보류'],
                }
                const s = await api.select(
                  scope,
                  view.identity.id,
                  input,
                  command.key('portfolio-select', input),
                  signal,
                )
                signal.throwIfAborted()
                if (expectedEpoch !== epoch.current) return
                setRecovery('none')
                setSelection(s)
                rememberServerRef('portfolioSelection', s.id)
              })
            }
          >
            고정 조합 선택 기록
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              command.busy
                ? '조합 작업을 처리하고 있습니다.'
                : '출력할 저장 평가를 먼저 조회하세요.'
            }
            unavailable={
              command.busy ||
              !evaluation ||
              !view ||
              recovery === 'uncertain' ||
              recovery === 'denied'
            }
            onClick={() =>
              void command.run(async (signal) => {
                if (!view || !evaluation) return
                lastOperation.current = 'read'
                const expectedEpoch = epoch.current
                setFile(null)
                const f = await api.exportCsv(
                  scope,
                  view.identity.id,
                  evaluation.id,
                  evaluation.document.fingerprint,
                  signal,
                )
                signal.throwIfAborted()
                if (expectedEpoch !== epoch.current) return
                setFile(f)
              })
            }
          >
            {dirty ? '이전 저장 평가 CSV 받기' : '서버 조합 CSV 받기'}
          </ScreenAction>
          {file && (
            <label className={styles.form}>
              서버 조합 CSV 본문
              <textarea aria-label="서버 조합 CSV 본문" readOnly value={file.content} rows={8} />
            </label>
          )}
          {selection && (
            <p data-testid="portfolio-selection">
              선택 {selection.id} · {selection.disposition} · 승인·예산 연결 전
            </p>
          )}
          <ScreenDialog
            open={confirm}
            title="조합 고정 저장 확인"
            onCancel={() => setConfirm(false)}
          >
            <p>현재 조합 세대와 미리보기 지문을 서버에서 다시 확인합니다.</p>
            <ScreenAction
              unavailableReason="조합 고정 작업을 처리하고 있습니다."
              onClick={() => setConfirm(false)}
            >
              조합 고정 취소
            </ScreenAction>
            <ScreenAction
              unavailableReason={
                command.busy
                  ? '조합 고정 작업을 처리하고 있습니다.'
                  : '변경한 조합을 저장하고 다시 미리보세요.'
              }
              unavailable={command.busy || dirty || !preview || blocked}
              onClick={() => {
                setConfirm(false)
                void runWrite(async (signal, expectedEpoch) => {
                  if (!view || !preview) return
                  const input = {
                    revisionId: view.revision.id,
                    expectedGeneration: view.identity.generation,
                    previewFingerprint: preview.fingerprint,
                  }
                  const e = await api.freeze(
                    scope,
                    view.identity.id,
                    input,
                    command.key('portfolio-freeze', input),
                    signal,
                  )
                  signal.throwIfAborted()
                  if (expectedEpoch !== epoch.current) return
                  setRecovery('none')
                  setEvaluation(e)
                  rememberServerRef('portfolioRun', e.id)
                  rememberServerRef('portfolioFingerprint', e.document.fingerprint)
                })
              }}
            >
              조합 고정 저장 확인
            </ScreenAction>
          </ScreenDialog>
        </>
      )}
    </ScreenPanel>
  )
}
