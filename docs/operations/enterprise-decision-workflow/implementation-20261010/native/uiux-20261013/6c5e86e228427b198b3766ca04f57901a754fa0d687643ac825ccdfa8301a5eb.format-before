'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { BaselineDto, BaselineListDto } from '@/application/platform/dtos/budgets'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { EnterpriseProjectBudgetApiClient } from '@/infrastructure/api-client/enterprise-project-budget-api-client'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentBaselineMappingFields,
  type InvestmentSavedBaselineMapping,
} from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/enterprise-editor.module.css'
const budgets = new EnterpriseProjectBudgetApiClient(serverWorkspaceApi)
const investments = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
export function ServerBaselineMappingEditor({
  scope,
  projectId,
  period,
  currency,
  budgetBasis,
  parentBusy,
  onSaved,
}: {
  readonly scope: EnterpriseScopeDto
  readonly projectId: string
  readonly period: InvestmentBaselineMappingFields['period']
  readonly currency: string
  readonly budgetBasis: InvestmentBaselineMappingFields['budgetBasis']
  readonly parentBusy: boolean
  readonly onSaved: (mapping: InvestmentSavedBaselineMapping['revision']) => void
}) {
  const [list, setList] = useState<BaselineListDto | null>(null)
  const [baseline, setBaseline] = useState<BaselineDto | null>(null)
  const [snapshotHash, setSnapshotHash] = useState('')
  const [periodIds, setPeriodIds] = useState<readonly string[]>([])
  const [interpretation, setInterpretation] = useState('')
  const [evidenceId, setEvidenceId] = useState(''),
    [applicabilityId, setApplicabilityId] = useState('')
  const [confirm, setConfirm] = useState(false),
    [saved, setSaved] = useState<InvestmentSavedBaselineMapping | null>(null)
  const command = useServerCommand(() => {
    setList(null)
    setBaseline(null)
    setSnapshotHash('')
    setSaved(null)
    setConfirm(false)
  })
  const load = async (signal: AbortSignal) => {
    setBaseline(null)
    setSnapshotHash('')
    setPeriodIds([])
    setSaved(null)
    const current = await budgets.list(projectId, signal)
    signal.throwIfAborted()
    setList(current)
  }
  useServerInitialLoad(load, command.run)
  const blocked = parentBusy || command.busy
  const invalidate = () => {
    setSaved(null)
    setConfirm(false)
  }
  const valid =
    baseline?.status === 'approved' &&
    baseline.snapshot.calculationCurrency === currency &&
    !!snapshotHash &&
    periodIds.length > 0 &&
    !!interpretation.trim() &&
    !!evidenceId.trim() &&
    !!applicabilityId.trim()
  const fields = (): InvestmentBaselineMappingFields => ({
    baselineId: baseline!.id,
    projectId,
    sourceSnapshotHash: snapshotHash,
    selectedPeriodIds: periodIds,
    period,
    budgetBasis,
    interpretation: interpretation.trim(),
    evidence: [
      {
        scope: 'public',
        dataType: 'user_assumption',
        revisionId: evidenceId.trim(),
        applicabilityRevisionId: applicabilityId.trim(),
      },
    ],
  })
  return (
    <ScreenPanel title="독립 예산 원본의 기간·비용 매핑 작성">
      <ScreenNotice title="새 매핑은 승인·예약·연결과 별도입니다">
        현재 승인된 프로젝트 기준선의 고정 원본과 선택 기간을 명시합니다. 해석 근거의 고정
        source·권리·적용 범위는 서버가 확인합니다. 이 저장으로 과거 기준선이나 투자 승인·지급을
        변경하지 않습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ScreenAction
        unavailable={blocked}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 독립 예산 원본 다시 조회
      </ScreenAction>
      {list?.current ? (
        <>
          <p>
            조회한 기준선 {list.current.id} · {list.current.status} · 원래 run {list.current.run.id}{' '}
            · {list.current.snapshot.calculationCurrency}
          </p>
          <ScreenAction
            unavailable={blocked}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() =>
              void command.run(async (signal) => {
                const current = list.current!
                const hash = await crypto.subtle.digest(
                  'SHA-256',
                  new TextEncoder().encode(canonicalJson(current.snapshot)),
                )
                signal.throwIfAborted()
                setBaseline(current)
                setSnapshotHash(
                  Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join(''),
                )
                setPeriodIds([])
                invalidate()
              })
            }
          >
            조회한 독립 기준선으로 매핑 초안 준비
          </ScreenAction>
        </>
      ) : (
        list && <p>승인된 프로젝트 예산 없음 · 독립 예산 승인 후 다시 조회합니다.</p>
      )}
      {baseline && (
        <div className={styles.stack}>
          <p data-testid="baseline-mapping-draft-source">
            원본 기준선 {baseline.id} · snapshot hash {snapshotHash} · 고정 원래 run{' '}
            {baseline.run.id}
          </p>
          <fieldset disabled={blocked}>
            <legend>명시적으로 연결할 원래 예산 기간</legend>
            {baseline.snapshot.periods.map((p) => (
              <label key={p.periodId}>
                <input
                  type="checkbox"
                  checked={periodIds.includes(p.periodId)}
                  onChange={(e) => {
                    setPeriodIds(
                      e.target.checked
                        ? [...periodIds, p.periodId]
                        : periodIds.filter((id) => id !== p.periodId),
                    )
                    invalidate()
                  }}
                />
                {p.label} · {p.periodId} · {p.amount} {baseline.snapshot.calculationCurrency}
              </label>
            ))}
          </fieldset>
          <p>
            매핑 대상 기간 {period.start} ~ {period.end} · {period.timeZone} · {budgetBasis} ·{' '}
            {currency}
          </p>
          {baseline.snapshot.calculationCurrency !== currency && (
            <p role="alert">
              원래 예산과 투자 통화가 다릅니다. 표시 환율로 승인 금액을 바꾸지 않으며 이 연결을
              보류합니다.
            </p>
          )}
          <label>
            기간 매핑 해석
            <textarea
              disabled={blocked}
              value={interpretation}
              onChange={(e) => {
                setInterpretation(e.target.value)
                invalidate()
              }}
            />
          </label>
          <label>
            기간 해석 고정 근거 개정
            <input
              disabled={blocked}
              value={evidenceId}
              onChange={(e) => {
                setEvidenceId(e.target.value)
                invalidate()
              }}
            />
          </label>
          <label>
            기간 해석 적용 범위 개정
            <input
              disabled={blocked}
              value={applicabilityId}
              onChange={(e) => {
                setApplicabilityId(e.target.value)
                invalidate()
              }}
            />
          </label>
          <ScreenAction
            unavailable={blocked || !valid || !!saved}
            unavailableReason={
              blocked
                ? '요청을 처리하고 있습니다.'
                : !valid
                  ? '입력과 고정 참조를 먼저 확인하세요.'
                  : '이미 고정한 기록입니다. 현재 기록을 다시 확인하세요.'
            }
            onClick={() => setConfirm(true)}
          >
            새 기간 매핑 저장 확인
          </ScreenAction>
        </div>
      )}
      {saved && (
        <p data-testid="baseline-mapping-created">
          새 고정 매핑 {saved.revision.id} · {saved.revision.payloadHash} · 독립 예산 승인 변경{' '}
          {String(saved.baselineApprovalChanged)} · 투자 승인 생성{' '}
          {String(saved.portfolioAuthorizationCreated)}
        </p>
      )}
      <ScreenDialog
        open={confirm}
        title="독립 예산 기간 매핑 저장 확인"
        onCancel={() => setConfirm(false)}
      >
        <p>
          원래 기준선 {baseline?.id}의 선택 기간 {periodIds.join(', ')}을 해석합니다. 투자 승인·예산
          연결은 별도 행동입니다.
        </p>
        <ScreenAction
          unavailable={blocked}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => setConfirm(false)}
        >
          기간 매핑 저장 취소
        </ScreenAction>
        <ScreenAction
          unavailable={blocked || !valid}
          unavailableReason={
            blocked ? '요청을 처리하고 있습니다.' : '입력과 고정 참조를 먼저 확인하세요.'
          }
          onClick={() =>
            void command.run(async (signal) => {
              const input = fields(),
                result = await investments.createBaselineMapping(
                  scope,
                  input,
                  command.key('baseline-mapping-create', input),
                  signal,
                )
              signal.throwIfAborted()
              const fixed = await investments.readBaselineMapping(scope, result.revision.id, signal)
              signal.throwIfAborted()
              setSaved(result)
              onSaved(fixed)
              setConfirm(false)
            })
          }
        >
          새 고정 기간 매핑 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
