'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { BaselineListDto } from '@/application/platform/dtos/budgets'
import { EnterpriseProjectBudgetApiClient } from '@/infrastructure/api-client/enterprise-project-budget-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'
const budgets = new EnterpriseProjectBudgetApiClient(serverWorkspaceApi)
export function ServerProjectBudgetPanel({ projectId }: { readonly projectId: string }) {
  const [list, setList] = useState<BaselineListDto | null>(null),
    [runId, setRunId] = useState(''),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState(false)
  const command = useServerCommand(() => setList(null))
  const load = async (signal: AbortSignal) => {
    const current = await budgets.list(projectId, signal)
    signal.throwIfAborted()
    setList(current)
  }
  useServerInitialLoad(load, command.run)
  return (
    <ScreenPanel title="독립 프로젝트 예산 기준선">
      <ScreenNotice title="합성 원래 계획 예산 · 투자 승인과 별도">
        기존 프로젝트의 완료·완전 계산 run을 독립 예산으로 승인합니다. Enterprise 완전 비용 투자
        승인이나 예약·연결을 대신하지 않습니다. 실제 지급·고객 승인이 아닙니다.
      </ScreenNotice>
      <p>고정 프로젝트 {projectId}</p>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <label className={styles.form}>
        예산 승인 원래 계산 run ID
        <input
          disabled={command.busy}
          value={runId}
          onChange={(event) => setRunId(event.target.value)}
        />
      </label>
      <label className={styles.form}>
        예산 승인 이유
        <textarea
          disabled={command.busy}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <ScreenAction
        unavailable={command.busy || !list || !runId.trim() || !reason.trim()}
        unavailableReason="현재 기준선 조회와 완료한 원래 계산 run 및 승인 이유가 필요합니다."
        onClick={() => setConfirm(true)}
      >
        독립 예산 승인 확인
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 예산 기준선 다시 조회
      </ScreenAction>
      {list && (
        <ScreenTable
          label="고정 프로젝트 예산 기준선"
          headings={['기준선', '상태', '원래 run', '원래 계산 금액', '승인 이유']}
        >
          {list.history.map((baseline) => (
            <tr key={baseline.id}>
              <th scope="row">{baseline.id}</th>
              <td>{baseline.status}</td>
              <td>{baseline.run.id}</td>
              <td>
                {baseline.snapshot.cumulative} {baseline.snapshot.calculationCurrency}
              </td>
              <td>{baseline.approvalReason}</td>
            </tr>
          ))}
        </ScreenTable>
      )}
      {list?.current && (
        <p data-testid="project-budget-baseline">
          합성 예산 기준선 {list.current.id} · {list.current.status} · {list.current.run.id} ·{' '}
          {list.current.snapshot.resultHash}
        </p>
      )}
      <ScreenDialog
        open={confirm}
        title="합성 예산 기준선 승인 확인"
        onCancel={() => setConfirm(false)}
      >
        <p>
          현재 기준선 {list?.current?.id ?? '없음'}을 서버에서 다시 확인합니다. 원래 고정 계산
          금액을 저장합니다.
        </p>
        <ScreenAction onClick={() => setConfirm(false)}>예산 승인 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy || !list}
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '현재 목록를 먼저 확인하세요.'
          }
          onClick={() => {
            setConfirm(false)
            void command.run(async (signal) => {
              if (!list) return
              const input = { runId, reason, expectedCurrentBaselineId: list.current?.id ?? null }
              await budgets.approve(
                projectId,
                input,
                command.key('project-budget-approve', input),
                signal,
              )
              signal.throwIfAborted()
              await load(signal)
            })
          }}
        >
          합성 예산 승인 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
