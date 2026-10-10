'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { DecisionAnalysisGraphs } from '@/presentation/enterprise/decision-analysis-graphs'
import { ScreenAction } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import workspace from '@/presentation/enterprise/decision-workspace.module.css'
import controls from '@/presentation/components/context-bar.module.css'

interface Props {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onDenied: (error: unknown) => void
}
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
  const [job, setJob] = useState<DecisionAnalysisJobView | null>(null)
  const [comparison, setComparison] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const mutation = useRef<AbortController | null>(null),
    detail = useRef<AbortController | null>(null)
  const poll = useRef<AbortController | null>(null)
  const command = useRef<{ comparison: string; key: string } | null>(null)
  const fail = useCallback(
    (error: unknown) => {
      setMessage(platformScreenError(error).message)
      if (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) {
        setJob(null)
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
          value.context.organizationId !== scope.organizationId ||
          value.context.dataMode !== scope.dataMode
        )
          throw new Error('분석 응답의 대상이 다릅니다.')
        setStatus(value)
        setJob(value.jobs.cost_graphs)
        setComparison(
          command.current?.comparison ??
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
    if (!job || !['queued', 'running'].includes(job.state) || message) return
    const controller = new AbortController()
    poll.current = controller
    const timer = setTimeout(() => {
      // 재시도 시각과 작업 소유권은 서버 시계로 판정합니다.
      const mayRun = canEvaluate && status?.startAvailable.cost_graphs
      const request = mayRun
        ? client.run(scope, job.jobId, controller.signal)
        : client.read(scope, job.jobId, controller.signal)
      void request
        .then((value) => {
          if (!controller.signal.aborted) setJob(value)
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
  }, [client, scope, job, canEvaluate, status, message, fail])
  const start = async (kind: 'cost_graphs' | 'sensitivity') => {
    if (
      kind !== 'cost_graphs' ||
      mutation.current ||
      !canEvaluate ||
      !status?.startAvailable.cost_graphs
    )
      return
    const controller = new AbortController()
    mutation.current = controller
    if (!command.current || command.current.comparison !== comparison)
      command.current = { comparison, key: crypto.randomUUID() }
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
          parameters: { axis: 'none', values: [], searchResolution: null },
          ...(comparison ? { comparisonEvaluationRunId: comparison } : {}),
        },
        controller.signal,
      )
      controller.signal.throwIfAborted()
      command.current = null
      setJob(value)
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
    if (!job || mutation.current) return
    poll.current?.abort()
    const controller = new AbortController()
    mutation.current = controller
    setBusy(true)
    try {
      const value = await client.cancel(scope, job.jobId, controller.signal)
      controller.signal.throwIfAborted()
      setJob(value)
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (mutation.current === controller) mutation.current = null
    }
  }
  const checkAccess = async () => {
    if (!job?.result) throw new Error('저장 결과가 없습니다.')
    detail.current?.abort()
    const controller = new AbortController()
    detail.current = controller
    try {
      const current = await client.read(scope, job.jobId, controller.signal)
      controller.signal.throwIfAborted()
      if (current.result?.payloadHash !== job.result.payloadHash) {
        setJob(null)
        throw new Error('저장 결과가 달라졌습니다.')
      }
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
      throw error
    }
  }
  const pending = job && ['queued', 'running'].includes(job.state)
  const output = job?.result?.output
  return (
    <div className={workspace.workspace}>
      {message && (
        <div>
          <p role="alert">{message}</p>
          <ScreenAction unavailable={busy} onClick={() => setRetry((v) => v + 1)}>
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
        <ScreenAction unavailable={busy} onClick={() => void cancel()}>
          분석 취소
        </ScreenAction>
      )}
      <DecisionAnalysisGraphs
        costGraphs={output?.analysisKind === 'cost_graphs' ? output.document : null}
        sensitivity={output?.analysisKind === 'sensitivity' ? output.document : null}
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
          sensitivity: false,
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
