'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionExecutionView } from '@/application/enterprise/dtos/decision-execution-plan'
import type { DecisionRecordDto } from '@/application/enterprise/dtos/decision-commands'
import { DecisionExecutionApiClient } from '@/infrastructure/api-client/decision-execution-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '../server/server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'

const api = new DecisionExecutionApiClient(serverWorkspaceApi),
  decisions = new EnterpriseDecisionApiClient(serverWorkspaceApi)
const date = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
const lines = (text: string) =>
  text
    .split('\n')
    .map((v) => v.trim())
    .filter(Boolean)
export function PresentationExecutionEditor({
  scope,
  initial,
}: {
  readonly scope: EnterpriseScope
  readonly initial: DecisionExecutionView
}) {
  const [plans, setPlans] = useState<readonly DecisionExecutionView[]>([]),
    [selection, setSelection] = useState<DecisionRecordDto | null>(null),
    [fingerprint, setFingerprint] = useState<string | null>(null),
    [ready, setReady] = useState(false),
    [dirty, setDirty] = useState(false),
    [start, setStart] = useState(date(initial.fields.plannedStart)),
    [end, setEnd] = useState(date(initial.fields.plannedEnd)),
    [description, setDescription] = useState(initial.fields.targetDescription),
    [success, setSuccess] = useState(initial.fields.successCriteria.join('\n')),
    [rollback, setRollback] = useState(initial.fields.rollbackCriteria.join('\n'))
  const command = useServerCommand(() => {
    setReady(false)
    setPlans([])
    setSelection(null)
    setFingerprint(null)
  })
  usePresentationEditGuard(dirty, command.busy)
  const load = async (signal: AbortSignal) => {
    const current = await decisions.read(scope, initial.caseId, { signal })
    if (!current.currentDecisionRecordId) throw new Error('현재 선택 기록을 먼저 저장해 주세요.')
    const selected = await decisions.readRecord(
      scope,
      initial.caseId,
      current.currentDecisionRecordId,
      signal,
    )
    const result = await api.list(scope, initial.caseId, signal)
    const evaluation = await decisions.readEvaluation(
      scope,
      initial.caseId,
      selected.evaluationRunId,
      signal,
    )
    signal.throwIfAborted()
    if (selected.id !== initial.selection.id || selected.selectionType !== 'select')
      throw new Error('선택이 변경됐습니다. 새 선택의 고정 평가에서 계획을 다시 여세요.')
    setSelection(selected)
    setFingerprint(evaluation.document.fingerprint)
    setPlans(result.items)
    setReady(true)
  }
  useServerInitialLoad(load, command.run)
  return (
    <ScreenPanel title="실행 계획 작성">
      <ScreenNotice title="계획과 실제 적용의 구분">
        일정·대상·완료 확인·복구 조건을 새 계획으로 저장합니다. 기존 계획은 보존합니다. 실제 적용
        기록이 없으면 계획 상태로 남습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(load)}
        onRetry={command.retry}
      />
      <fieldset
        disabled={!ready || command.busy}
        className={styles.form}
        onChangeCapture={() => setDirty(true)}
      >
        <label>
          계획 시작일 · 한국 시간
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          계획 종료일 · 한국 시간
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>
          적용 대상과 범위
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          완료 확인 조건 · 한 줄에 하나
          <textarea value={success} onChange={(e) => setSuccess(e.target.value)} />
        </label>
        <label>
          복구 조건 · 한 줄에 하나
          <textarea value={rollback} onChange={(e) => setRollback(e.target.value)} />
        </label>
      </fieldset>
      <ScreenAction
        unavailable={!ready || command.busy || !selection || !fingerprint || !dirty}
        unavailableReason="현재 선택과 입력 변경을 확인해 주세요."
        onClick={() =>
          void command.run(async (signal) => {
            if (!selection || !fingerprint) return
            const input = {
              decisionRecordId: selection.id,
              evaluationFingerprint: fingerprint,
              fields: {
                ownerRole: initial.fields.ownerRole,
                assigneeUserId: initial.fields.assigneeUserId,
                plannedStart: start + 'T00:00:00+09:00',
                plannedEnd: end + 'T00:00:00+09:00',
                targetDescription: description,
                successCriteria: lines(success),
                rollbackCriteria: lines(rollback),
              },
            }
            const saved = await api.create(
              scope,
              initial.caseId,
              input,
              command.key('execution-plan', input),
              signal,
            )
            const result = await api.list(scope, initial.caseId, signal)
            signal.throwIfAborted()
            if (saved.fields.state !== 'planned' || saved.observations.length)
              throw new Error('새 계획의 상태를 확인해 주세요.')
            setPlans(result.items)
            setDirty(false)
          })
        }
      >
        새 실행 계획 저장
      </ScreenAction>
      <ScreenTable
        label="저장한 실행 계획"
        headings={['시작일', '종료일', '대상과 범위', '상태', '적용 기록']}
      >
        {plans.map((plan) => (
          <tr key={plan.planId}>
            <td>{date(plan.fields.plannedStart)}</td>
            <td>{date(plan.fields.plannedEnd)}</td>
            <td>{plan.fields.targetDescription}</td>
            <td>{plan.fields.state === 'planned' ? '계획' : plan.fields.state}</td>
            <td>{plan.observations.length}건</td>
          </tr>
        ))}
      </ScreenTable>
    </ScreenPanel>
  )
}
