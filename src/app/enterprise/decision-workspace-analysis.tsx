'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionSensitivityAxesView } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import type { DecisionSensitivityAxis } from '@/domain/enterprise/decision-multi-axis-sensitivity'
import type { DecisionAnalysisParameters } from '@/domain/enterprise/analysis-job'
import { DecisionSensitivityAxisControls } from './decision-sensitivity-axis-controls'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { DecisionAnalysisGraphs } from '@/presentation/enterprise/decision-analysis-graphs'
import {
  ScreenAction,
  ScreenPanel,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import workspace from '@/presentation/enterprise/decision-workspace.module.css'
import controls from '@/presentation/components/context-bar.module.css'

interface Props {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onDenied: (error: unknown) => void
}
type AnalysisKind = 'cost_graphs' | 'sensitivity'
const noJobs = { cost_graphs: null, sensitivity: null }
export function DecisionWorkspaceAnalysis(props: Props) {
  return (
    <AnalysisTarget
      key={`${props.view.context.organizationId}:${props.view.context.dataMode}:${props.view.context.evaluationRunId}`}
      {...props}
    />
  )
}
function AnalysisTarget({ api, view, canEvaluate, onDenied }: Props) {
  const client = useMemo(() => new DecisionAnalysisApiClient(api), [api])
  const scope = view.context
  const [status, setStatus] = useState<DecisionAnalysisStatus | null>(null)
  const [jobs, setJobs] = useState<DecisionAnalysisStatus['jobs']>(noJobs)
  const [lastKind, setLastKind] = useState<AnalysisKind>('cost_graphs')
  const pendingKind = (['cost_graphs', 'sensitivity'] as const).find((kind) =>
    ['queued', 'running'].includes(jobs[kind]?.state ?? ''),
  )
  const job = jobs[pendingKind ?? lastKind] ?? jobs.cost_graphs ?? jobs.sensitivity
  const setJob = useCallback((kind: AnalysisKind, value: DecisionAnalysisJobView | null) => {
    setJobs((previous) => ({ ...previous, [kind]: value }))
  }, [])
  const [comparison, setComparison] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const mutation = useRef<AbortController | null>(null),
    detail = useRef<AbortController | null>(null)
  const poll = useRef<AbortController | null>(null)
  const command = useRef<{
    kind: AnalysisKind
    comparison: string
    axisKey: string
    key: string
  } | null>(null)
  const fail = useCallback(
    (error: unknown) => {
      setMessage(platformScreenError(error).message)
      if (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) {
        setJobs(noJobs)
        setStatus(null)
        onDenied(error)
      }
    },
    [onDenied],
  )
  useEffect(() => {
    const controller = new AbortController()
    void client
      .status(scope, scope.caseId, scope.evaluationRunId, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        if (
          value.format !== 'ai-cost-dashboard/decision-analysis-status' ||
          value.context.evaluationRunId !== scope.evaluationRunId ||
          value.context.caseId !== scope.caseId ||
          value.context.organizationId !== scope.organizationId ||
          value.context.dataMode !== scope.dataMode
        )
          throw new Error('분석 응답의 대상이 다릅니다.')
        setStatus(value)
        setJobs(value.jobs)
        setComparison(
          (command.current?.kind === 'cost_graphs' ? command.current.comparison : undefined) ??
            value.jobs.cost_graphs?.input.comparisonEvaluationRunId ??
            '',
        )
        setMessage('')
      })
      .catch((error) => {
        if (!controller.signal.aborted) fail(error)
      })
    return () => {
      controller.abort()
      mutation.current?.abort()
      detail.current?.abort()
    }
  }, [client, scope, fail, retry])
  useEffect(() => {
    if (!job || !pendingKind || message) return
    const controller = new AbortController()
    poll.current = controller
    const timer = setTimeout(() => {
      // 재시도 시각과 작업 소유권은 서버 시계로 판정합니다.
      const mayRun = canEvaluate && status?.startAvailable[pendingKind]
      const request = mayRun
        ? client.run(scope, job.jobId, controller.signal)
        : client.read(scope, job.jobId, controller.signal)
      void request
        .then((value) => {
          if (!controller.signal.aborted) setJob(pendingKind, value)
        })
        .catch((error) => {
          if (!controller.signal.aborted) fail(error)
        })
    }, 2000)
    return () => {
      clearTimeout(timer)
      controller.abort()
      if (poll.current === controller) poll.current = null
    }
  }, [client, scope, job, pendingKind, canEvaluate, status, message, fail, setJob])
  const start = async (
    kind: 'cost_graphs' | 'sensitivity',
    axes?: { view: DecisionSensitivityAxesView; axis: DecisionSensitivityAxis },
  ) => {
    if (mutation.current || pendingKind || !canEvaluate || !status?.startAvailable[kind]) return
    const controller = new AbortController()
    mutation.current = controller
    const selectedComparison = kind === 'cost_graphs' ? comparison : ''
    let parameters: DecisionAnalysisParameters | undefined =
      kind === 'sensitivity'
        ? status.sensitivityModel?.parameters
        : { axis: 'none' as const, values: [], searchResolution: null }
    let axisPolicyPin
    if (axes) {
      const chosen = axes.view.axes.find((value) => value.axis === axes.axis && value.allowed),
        policy = axes.view.fixedPolicy
      if (!chosen || !policy || !axes.view.actions.enqueue.allowed) {
        mutation.current = null
        return
      }
      axisPolicyPin = {
        evidenceRevisionId: policy.evidenceRevisionId,
        payloadHash: policy.payloadHash,
        modelSourceManifestHash: axes.view.context.modelSourceManifestHash,
      }
      if (axes.axis === 'assumption_scenarios')
        parameters = {
          axis: axes.axis,
          values: [],
          searchResolution: null,
          scenarioIds: axes.view.scenarios.map((value) => value.id),
        }
      else {
        const values = [chosen.low, chosen.base, chosen.high]
        if (values.some((value) => value === null)) {
          mutation.current = null
          setMessage('분석 범위의 낮음·기준·높음 근거가 모두 필요합니다.')
          return
        }
        parameters = {
          axis: axes.axis,
          values: [...new Set(values as string[])],
          searchResolution: axes.axis === 'fx_rate' ? '1' : '0.001',
        }
      }
    }
    if (!parameters) {
      mutation.current = null
      return
    }
    const axisKey = axes ? `${axes.axis}:${axisPolicyPin?.payloadHash}` : ''
    if (
      !command.current ||
      command.current.kind !== kind ||
      command.current.comparison !== selectedComparison ||
      command.current.axisKey !== axisKey
    )
      command.current = { kind, comparison: selectedComparison, axisKey, key: crypto.randomUUID() }
    setBusy(true)
    setMessage('')
    try {
      const value = await client.enqueue(
        {
          scope,
          caseId: scope.caseId,
          expectedCaseRevisionId: scope.caseRevisionId,
          evaluationRunId: scope.evaluationRunId,
          evaluationFingerprint: view.basis.fingerprint,
          commandId: command.current.key,
          analysisKind: kind,
          parameters,
          ...(axisPolicyPin ? { axisPolicyPin } : {}),
          ...(selectedComparison ? { comparisonEvaluationRunId: selectedComparison } : {}),
        },
        controller.signal,
      )
      controller.signal.throwIfAborted()
      command.current = null
      setLastKind(kind)
      setJob(kind, value)
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof PlatformApiError && error.status < 500 && error.status !== 429)
          command.current = null
        fail(error)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (mutation.current === controller) mutation.current = null
    }
  }
  const cancel = async () => {
    if (!job || !pendingKind || mutation.current) return
    poll.current?.abort()
    const controller = new AbortController()
    mutation.current = controller
    setBusy(true)
    try {
      const value = await client.cancel(scope, job.jobId, controller.signal)
      controller.signal.throwIfAborted()
      setJob(pendingKind, value)
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (mutation.current === controller) mutation.current = null
    }
  }
  const checkAccess = async () => {
    const shown = Object.values(jobs).filter(
      (value): value is DecisionAnalysisJobView => value !== null && value.result !== null,
    )
    if (!shown.length) throw new Error('저장 결과가 없습니다.')
    detail.current?.abort()
    const controller = new AbortController()
    detail.current = controller
    try {
      for (const saved of shown) {
        const current = await client.read(scope, saved.jobId, controller.signal)
        controller.signal.throwIfAborted()
        if (current.result?.payloadHash !== saved.result?.payloadHash) {
          setJobs(noJobs)
          throw new Error('저장 결과가 달라졌습니다.')
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
      throw error
    }
  }
  const pending = !!pendingKind
  const costOutput = jobs.cost_graphs?.result?.output
  const sensitivityOutput = jobs.sensitivity?.result?.output
  return (
    <div className={workspace.workspace}>
      {message && (
        <div>
          <p role="alert">{message}</p>
          <ScreenAction
            unavailable={busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => setRetry((v) => v + 1)}
          >
            분석 다시 조회
          </ScreenAction>
        </div>
      )}
      {!status && !message && <p role="status">저장된 분석을 확인하고 있습니다.</p>}
      {!!status?.comparisonEvaluations.length && (
        <label className={workspace.bars}>
          변화 요인 비교 기준
          <select
            className={controls.select}
            value={comparison}
            disabled={busy || !!pending}
            onChange={(event) => {
              setComparison(event.target.value)
              command.current = null
            }}
          >
            <option value="">비교 평가 없음</option>
            {status.comparisonEvaluations.map((item, index) => (
              <option
                key={item.id}
                value={item.id}
              >{`${index + 1}. ${item.period.start.slice(0, 10)}~${item.period.end.slice(0, 10)} · ${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(item.createdAt))}`}</option>
            ))}
          </select>
          <span>
            선택한 비교 기준은 분석을 실행한 뒤 그래프에 반영됩니다. 같은 기간의 정정은 시계열
            합계에 중복해서 더하지 않습니다.
          </span>
        </label>
      )}
      {pending && canEvaluate && (
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void cancel()}
        >
          분석 취소
        </ScreenAction>
      )}
      {status?.sensitivityModel && (
        <ScreenPanel title="수요별 비용의 산정 근거">
          <p>
            저장한 업무량·공수와 공개 가격으로 계산한 계획 가정입니다. 실제 청구나 전체 비용, 대안의
            품질 충족을 뜻하지 않습니다.
          </p>
          <p>
            공개 가격의 적용 기간은 미확인입니다. 아래 기준일의 가격을 고정해 비교하며, 환율은 함께
            고정합니다.
          </p>
          {status.sensitivityModel.publicConversion && (
            <p>
              1 {status.sensitivityModel.publicConversion.quotedCurrency} ={' '}
              {formatScreenAmount(status.sensitivityModel.publicConversion.fixedRate)}{' '}
              {status.sensitivityModel.publicConversion.reportCurrency}. 공개 토큰 단가에만 적용하며
              인건비·고정비는 저장한 통화를 유지합니다.
            </p>
          )}
          <ul>
            {status.sensitivityModel.publicSources.map((source) => (
              <li key={source.revisionId}>
                <a href={source.sourceLocation} target="_blank" rel="noreferrer">
                  {source.publisher}
                </a>
                {' · '}
                {source.observedAt.slice(0, 10)}
                {' · '}
                <a href={source.licenseLocation} target="_blank" rel="noreferrer">
                  {source.licenseName}
                </a>
                <p>{source.attribution}</p>
              </li>
            ))}
          </ul>
        </ScreenPanel>
      )}
      {status?.sensitivityModel && (
        <DecisionSensitivityAxisControls
          api={api}
          view={view}
          canEvaluate={canEvaluate && !busy && !pending}
          onDenied={onDenied}
          onStart={(fixed, axis) => void start('sensitivity', { view: fixed, axis })}
        />
      )}
      <DecisionAnalysisGraphs
        costGraphs={costOutput?.analysisKind === 'cost_graphs' ? costOutput.document : null}
        sensitivity={
          sensitivityOutput?.analysisKind === 'sensitivity' ? sensitivityOutput.document : null
        }
        job={
          job
            ? {
                id: job.jobId,
                status: job.state,
                ...(job.errorCode
                  ? {
                      errorLabel:
                        '분석을 완료하지 못했습니다. 저장된 입력으로 다시 시도할 수 있습니다.',
                    }
                  : {}),
              }
            : null
        }
        startAvailable={{
          cost_graphs: !!status?.startAvailable.cost_graphs && canEvaluate && !busy && !pending,
          sensitivity:
            !!status?.startAvailable.sensitivity &&
            !!status.sensitivityModel &&
            canEvaluate &&
            !busy &&
            !pending,
        }}
        onStart={(kind) => void start(kind)}
        onCheckAccess={checkAccess}
        alternativeName={(id) =>
          view.decisionCase.alternatives.find((v) => v.id === id)?.name ?? '대안'
        }
      />
    </div>
  )
}
