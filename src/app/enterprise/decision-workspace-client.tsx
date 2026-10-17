'use client'

import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import acp from '@/presentation/enterprise/acp-decision-review.module.css'
import { DecisionHeaderTools } from './decision-header-tools'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DecisionWorkspaceAnalysis } from './decision-workspace-analysis'
import { DecisionWorkspaceModelCosts } from './decision-workspace-model-costs'
import { DecisionWorkspaceElectricity } from './decision-workspace-electricity'
import { DecisionWorkspaceGpu } from './decision-workspace-gpu'
import type { DecisionMacroSelection } from './decision-macro-investment'
import { DecisionWorkspaceLabor } from './decision-workspace-labor'
import { DecisionWorkspaceRecord } from './decision-workspace-record'
import { DecisionWorkspaceReviewRequests } from './decision-workspace-review-requests'
import { DecisionSupplyChainWorkspace } from './decision-supply-chain-workspace'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { DecisionWorkspaceApiClient } from '@/infrastructure/api-client/decision-workspace-api-client'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import {
  DecisionWorkspaceDetail,
  DecisionWorkspaceScreen,
} from '@/presentation/enterprise/decision-workspace-screen'
import { platformScreenError } from '@/presentation/platform/platform-error'

interface Props {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string | null
  readonly contractVersion?: 'token-supply-chain/1'
  readonly expectedFingerprint?: string
  readonly paymentClassificationId?: string
  readonly macroSelection?: DecisionMacroSelection
  readonly identityKey: string
  readonly organizationName?: string
  readonly canEvaluate: boolean
  readonly canRecord?: boolean
  readonly onEvaluation: (id: string, contractVersion?: 'token-supply-chain/1') => void
}
type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'case'; value: DecisionCaseViewDto }
  | { status: 'ready'; value: DecisionWorkspaceDto }

/** 조직·세션·고정 평가가 바뀌면 화면과 진행 중인 요청을 함께 버립니다. */
export function DecisionWorkspaceClient(props: Props) {
  if (props.contractVersion === 'token-supply-chain/1')
    return (
      <EnterpriseShell
        organizationLabel={props.organizationName}
        headerTools={
          <DecisionHeaderTools
            api={props.api}
            scope={props.scope}
            identityKey={props.identityKey}
            screen="D02"
          />
        }
        dto={{
          title: '공급망 안건 검토',
          periodLabel: '등록 업무 결과 · 현재 원천 · 고정 근거',
          dataMode: props.scope.dataMode,
          actions: { freeze: { reason: '검토안 고정과 선택·승인은 별도입니다.' } },
        }}
        activeArea="case"
        tabs={[]}
        statusLabel="공급망 비교"
        navHrefs={{
          analysis: `/enterprise/${props.scope.organizationId}/analysis?dataMode=${props.scope.dataMode}`,
          home: `/enterprise/${props.scope.organizationId}/decision-home?dataMode=${props.scope.dataMode}`,
          case: `/enterprise/${props.scope.organizationId}/decision-cases/${props.caseId}/workspace?dataMode=${props.scope.dataMode}&contractVersion=token-supply-chain%2F1`,
        }}
      >
        <DecisionSupplyChainWorkspace
          api={props.api}
          scope={props.scope}
          caseId={props.caseId}
          identityKey={props.identityKey}
          canEvaluate={props.canEvaluate}
          canRecord={props.canRecord}
          frozenEvaluationId={props.evaluationRunId}
          expectedFingerprint={props.expectedFingerprint}
          onFrozen={(value) => props.onEvaluation(value.id, 'token-supply-chain/1')}
        />
      </EnterpriseShell>
    )
  const key = [
    props.identityKey,
    props.scope.organizationId,
    props.scope.dataMode,
    props.caseId,
    props.evaluationRunId,
    props.expectedFingerprint,
    props.canEvaluate,
    props.canRecord,
  ].join(':')
  return <WorkspaceTarget key={key} {...props} />
}
function WorkspaceTarget({
  organizationName,
  api,
  scope,
  caseId,
  evaluationRunId,
  expectedFingerprint,
  paymentClassificationId,
  macroSelection,
  canEvaluate,
  identityKey,
  canRecord = false,
  onEvaluation,
}: Props) {
  const presentation = usePresentationNavigation()
  const client = useMemo(() => new DecisionWorkspaceApiClient(api), [api])
  const cases = useMemo(() => new EnterpriseDecisionApiClient(api), [api])
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [modelRevision, setModelRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [detail, setDetail] = useState<{
    pointId: string
    value: DecisionWorkspaceGraphDetailDto | null
  } | null>(null)
  const detailRequest = useRef<AbortController | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const commandKey = useRef<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const targetScope = { organizationId: scope.organizationId, dataMode: scope.dataMode }
    const read = evaluationRunId
      ? client
          .read(targetScope, caseId, evaluationRunId, controller.signal)
          .then((value): State => {
            if (expectedFingerprint && value.basis.fingerprint !== expectedFingerprint)
              throw new Error('고정 평가의 지문이 다릅니다.')
            return { status: 'ready', value }
          })
      : cases
          .read(targetScope, caseId, { signal: controller.signal })
          .then((value): State => ({ status: 'case', value }))
    void read.then(
      (value) => {
        if (!controller.signal.aborted) setState(value)
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({ status: 'error', message: platformScreenError(error).message })
      },
    )
    return () => {
      controller.abort()
      detailRequest.current?.abort()
      mutation.current?.abort()
    }
  }, [
    client,
    cases,
    scope.organizationId,
    scope.dataMode,
    caseId,
    evaluationRunId,
    expectedFingerprint,
    attempt,
  ])
  const clearForDenied = useCallback((error: unknown) => {
    if (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) {
      setState({ status: 'error', message: platformScreenError(error).message })
      setDetail(null)
    }
  }, [])
  const clearForReviewDenied = useCallback((error: unknown) => {
    detailRequest.current?.abort()
    mutation.current?.abort()
    setDetail(null)
    setState({ status: 'error', message: platformScreenError(error).message })
  }, [])
  const readAgain = () => {
    setState({ status: 'loading' })
    setDetail(null)
    setMessage('')
    setAttempt((v) => v + 1)
  }
  const evaluate = async () => {
    if (mutation.current || !canEvaluate || !['case', 'ready'].includes(state.status)) return
    const revision =
      state.status === 'ready'
        ? state.value.decisionCase.revision
        : state.status === 'case'
          ? state.value.revision
          : null
    if (!revision) return
    const controller = new AbortController()
    mutation.current = controller
    commandKey.current ??= crypto.randomUUID()
    setBusy(true)
    setMessage('')
    try {
      const saved = await client.evaluate(
        scope,
        caseId,
        revision.id,
        commandKey.current,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      commandKey.current = null
      onEvaluation(saved.id)
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof PlatformApiError && error.status < 500 && error.status !== 429)
          commandKey.current = null
        clearForDenied(error)
        setMessage(platformScreenError(error).message)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (mutation.current === controller) mutation.current = null
    }
  }
  const openDetails = async (graphId: 'G03' | 'G04', pointId: string) => {
    if (state.status !== 'ready' || !evaluationRunId) return
    detailRequest.current?.abort()
    const controller = new AbortController()
    detailRequest.current = controller
    setDetail({ pointId, value: null })
    setMessage('')
    try {
      const value = await client.detail(
        scope,
        caseId,
        evaluationRunId,
        graphId,
        pointId,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      const previous = state.value.table.find((point) => point.pointId === pointId)
      if (
        !previous ||
        value.context.caseRevisionId !== state.value.context.caseRevisionId ||
        value.point.evaluationRunId !== evaluationRunId ||
        value.context.evaluationRunId !== evaluationRunId ||
        value.context.organizationId !== scope.organizationId ||
        value.context.dataMode !== scope.dataMode ||
        value.context.caseId !== caseId ||
        value.graphId !== graphId ||
        value.point.pointId !== pointId ||
        value.basis.fingerprint !== state.value.basis.fingerprint ||
        (value.point.quality.sourceBasis?.fingerprint ?? null) !==
          (previous?.quality.sourceBasis?.fingerprint ?? null)
      ) {
        setDetail(null)
        setState({
          status: 'error',
          message: '고정 근거가 변경되었습니다. 현재 자료를 다시 조회하세요.',
        })
        return
      }
      setDetail({ pointId, value })
    } catch (error) {
      if (!controller.signal.aborted) {
        setDetail(null)
        clearForDenied(error)
        setMessage(platformScreenError(error).message)
      }
    }
  }
  const view = state.status === 'ready' ? state.value : null
  const record = view?.decisionCase ?? (state.status === 'case' ? state.value : null)
  const currentQuery = new URLSearchParams({ dataMode: scope.dataMode })
  if (evaluationRunId) currentQuery.set('evaluationRunId', evaluationRunId)
  if (view) currentQuery.set('fingerprint', view.basis.fingerprint)
  if (paymentClassificationId) currentQuery.set('paymentClassificationId', paymentClassificationId)
  if (macroSelection) {
    currentQuery.set('macroAlternativeId', macroSelection.alternativeRevisionId)
    if (macroSelection.policyId) currentQuery.set('macroPolicyId', macroSelection.policyId)
  }
  const currentHref = `/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?${currentQuery}`
  const close = () => {
    detailRequest.current?.abort()
    setDetail(null)
  }
  return (
    <EnterpriseShell
      organizationLabel={organizationName}
      headerTools={
        <DecisionHeaderTools api={api} scope={scope} identityKey={identityKey} screen="D02" />
      }
      dto={{
        title: record?.revision.name ?? '안건 검토',
        periodLabel: '자동 원천 · 고정 평가',
        dataMode: scope.dataMode,
        actions: { freeze: { reason: '평가 저장과 선택·승인은 별도입니다.' } },
      }}
      activeArea="case"
      tabs={[]}
      statusLabel="고정 비교"
      readOnlyComparison={
        record ? { currency: record.revision.currency, costBasis: record.revision.costBasis } : null
      }
      navHrefs={{
        analysis: `/enterprise/${scope.organizationId}/analysis?dataMode=${scope.dataMode}`,
        home: `/enterprise/${scope.organizationId}/decision-home?dataMode=${scope.dataMode}`,
        case: currentHref,
        cost: `${currentHref}#decision-comparison`,
      }}
    >
      {message && (
        <div>
          <p role="alert">{message}</p>
          <ScreenAction
            unavailable={busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={readAgain}
          >
            현재 자료 다시 조회
          </ScreenAction>
        </div>
      )}
      {busy && (
        <p role="status">현재 자료로 기준안을 평가하고 있습니다. 완료되면 새 고정 평가를 엽니다.</p>
      )}
      {state.status === 'loading' && (
        <ScreenPanel title="안건 자료 확인">
          <p role="status">고정 평가와 현재 조회 권한을 확인하고 있습니다.</p>
        </ScreenPanel>
      )}
      {state.status === 'error' && (
        <ScreenPanel title="안건을 불러오지 못했습니다">
          <p role="alert">{state.message}</p>
          <ScreenAction onClick={readAgain}>다시 조회</ScreenAction>
        </ScreenPanel>
      )}
      {state.status === 'case' && (
        <ScreenPanel title="자동 자료로 기준안을 평가하세요">
          <p>{state.value.revision.purpose}</p>
          <ScreenNotice title="자료 범위">
            이미 수집된 업무·매핑·청구를 사용합니다. 원천 숫자를 다시 입력할 필요가 없습니다. 다른
            대안의 비용과 품질이 없으면 미확인으로 남습니다.
          </ScreenNotice>
          <ScreenAction
            unavailable={!canEvaluate || busy}
            unavailableReason="평가 저장 권한 또는 기능 설정이 필요합니다."
            onClick={() => void evaluate()}
          >
            자동 자료로 기준안 평가
          </ScreenAction>
        </ScreenPanel>
      )}
      {view?.freshness.headChanged && (
        <ScreenLink
          href={`/enterprise/${scope.organizationId}/decision-cases/${caseId}/workspace?dataMode=demo`}
        >
          현재 안건에서 다시 검토
        </ScreenLink>
      )}
      {view && (
        <ScreenLink
          href={
            presentation?.caseHref
              ? presentation.caseHref + '#decision-record'
              : `/enterprise/${scope.organizationId}/decision-cases/${caseId}/review?${currentQuery}`
          }
        >
          이 고정 평가로 결정 검토
        </ScreenLink>
      )}
      {view && (
        <DecisionWorkspaceScreen
          view={view}
          analysis={
            <DecisionWorkspaceAnalysis
              key={modelRevision}
              api={api}
              view={view}
              canEvaluate={canEvaluate}
              onDenied={clearForDenied}
            />
          }
          modelCosts={
            <>
              <DecisionWorkspaceModelCosts
                key={modelRevision}
                api={api}
                view={view}
                canEvaluate={canEvaluate}
                onEvaluation={onEvaluation}
                onDenied={clearForDenied}
              />
              <DecisionWorkspaceLabor
                api={api}
                view={view}
                canEvaluate={canEvaluate}
                onFixed={() => setModelRevision((value) => value + 1)}
                onDenied={clearForDenied}
              />
              <DecisionWorkspaceElectricity
                key={view.context.evaluationRunId}
                api={api}
                view={view}
                canEvaluate={canEvaluate}
                onEvaluation={onEvaluation}
                onDenied={clearForDenied}
              />
              <DecisionWorkspaceGpu
                api={api}
                view={view}
                canEvaluate={canEvaluate}
                onEvaluation={onEvaluation}
                onDenied={clearForDenied}
              />
            </>
          }
          onDetails={(graph, point) => void openDetails(graph, point)}
          onEvaluate={() => void evaluate()}
          busy={busy}
        />
      )}
      {view && (
        <details
          className={acp.disclosure}
          open={
            typeof window !== 'undefined' &&
            ['#decision-record', '#review-requests'].includes(window.location.hash)
          }
        >
          <summary>선택 기록·검토 요청</summary>
          <div className={acp.content}>
            <DecisionWorkspaceRecord
              api={api}
              view={view}
              canRecord={canRecord}
              onDenied={clearForDenied}
            />
            <DecisionWorkspaceReviewRequests
              api={api}
              view={view}
              identityKey={identityKey}
              onDenied={clearForReviewDenied}
            />
          </div>
        </details>
      )}
      {detail && (
        <DecisionWorkspaceDetail
          detail={detail.value}
          name={record?.alternatives.find((a) => a.id === detail.pointId)?.name ?? '대안'}
          constraints={record?.revision.constraints}
          onClose={close}
        />
      )}
    </EnterpriseShell>
  )
}
