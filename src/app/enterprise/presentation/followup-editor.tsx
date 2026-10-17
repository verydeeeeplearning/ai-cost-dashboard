'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { MeasurementDatasetViewDto } from '@/application/enterprise/dtos/observations'
import {
  EnterpriseFollowupComparisonApiClient,
  type FollowupComparison,
} from '@/infrastructure/api-client/enterprise-followup-comparison-api-client'
import { EnterpriseObservationApiClient } from '@/infrastructure/api-client/enterprise-observation-api-client'
import {
  EnterpriseTcaLedgerApiClient,
  type TcaServerLedger,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { enterpriseServerPath } from '@/infrastructure/api-client/enterprise-wire'
import { DecisionFollowupComparison } from '@/presentation/enterprise/decision-followup-screen'
import {
  ScreenPanel,
  ScreenAction,
  ScreenNotice,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { explainDecisionFollowupReason } from '@/presentation/enterprise/decision-followup-reasons'
import { PresentationCostEditor } from './cost-editor'
import { PresentationMissingCostEditor, sameFollowupCostScope } from './missing-cost-editor'
import { PresentationMeasurementEditor } from './measurement-editor'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  rememberServerRef,
  serverRef,
} from '../server/server-workspace-session'

const api = new EnterpriseFollowupComparisonApiClient(serverWorkspaceApi),
  measurements = new EnterpriseObservationApiClient(serverWorkspaceApi),
  ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi)
export function PresentationFollowupEditor({
  scope,
  initial,
}: {
  readonly scope: EnterpriseScope
  readonly initial: FollowupComparison
}) {
  const [current, setCurrent] = useState(initial),
    [ready, setReady] = useState(false),
    [ledger, setLedger] = useState<TcaServerLedger | null>(null),
    [dataset, setDataset] = useState<MeasurementDatasetViewDto | null>(null),
    [costRevision, setCostRevision] = useState(initial.selection.actualCostLedgerRevisionId),
    [outcomeRevision, setOutcomeRevision] = useState(
      initial.selection.actualOutcomeDatasetRevisionId,
    )
  const [costPending, setCostPending] = useState(false),
    [measurementPending, setMeasurementPending] = useState(false),
    [replacements, setReplacements] = useState<readonly string[]>([])
  const [missingCostPlan, setMissingCostPlan] = useState<TcaServerLedger | null>(null)
  const recoverable = (reasons: readonly string[]) =>
    reasons.every((r) => ['ACTUAL_COST_LEDGER_REPLACED', 'ACTUAL_MEASUREMENT_REPLACED'].includes(r))
  const command = useServerCommand(() => {
    setReady(false)
    setLedger(null)
    setDataset(null)
    setReplacements([])
  })
  const load = async (signal: AbortSignal) => {
    const read = await api.read(
      scope,
      initial.caseId,
      serverRef('followupComparison') ?? initial.id,
      signal,
    )
    signal.throwIfAborted()
    if (!recoverable(read.currentRestrictions))
      throw new Error('현재 원천 상태로 비교 입력을 변경할 수 없습니다.')
    setReplacements(read.currentRestrictions)
    const value = read.document
    if (value.caseId !== initial.caseId) throw new Error('현재 사례와 다른 비교입니다.')
    setCurrent(value)
    if (value.selection.actualCostLedgerRevisionId) {
      const pin = value.sourcePins.find(
        (p) => p.kind === 'cost_ledger' && p.id === value.selection.actualCostLedgerRevisionId,
      )
      if (!pin) throw new Error('관측 원가의 고정 원천이 필요합니다.')
      const fixed = await serverWorkspaceApi.request<TcaServerLedger>(
        enterpriseServerPath(scope, `tca-ledger-revisions/${pin.id}`) +
          `?dataMode=${scope.dataMode}&expectedLedgerHash=${pin.payloadHash}`,
        { signal },
      )
      const head = await ledgers.read(scope, fixed.ledgerId, undefined, signal)
      signal.throwIfAborted()
      setLedger(head)
      setCostRevision(head.revision.id)
    } else {
      const planId = value.selection.adjustedPlanLedgerRevisionId
      const pin = value.sourcePins.find((p) => p.kind === 'cost_ledger' && p.id === planId)
      if (planId && pin) {
        const plan = await serverWorkspaceApi.request<TcaServerLedger>(
          enterpriseServerPath(scope, `tca-ledger-revisions/${planId}`) +
            `?dataMode=${scope.dataMode}&expectedLedgerHash=${pin.payloadHash}`,
          { signal },
        )
        signal.throwIfAborted()
        setMissingCostPlan(plan)
        const savedId = serverRef('followupMissingCostLedger')
        if (savedId) {
          const saved = await ledgers.read(scope, savedId, undefined, signal)
          signal.throwIfAborted()
          if (!sameFollowupCostScope(plan.boundary, saved.boundary))
            throw new Error('현재 비교와 다른 업무·기간의 관측 원가입니다.')
          setLedger(saved)
          setCostRevision(saved.revision.id)
        } else {
          setLedger(null)
          setCostRevision(null)
        }
      } else {
        setMissingCostPlan(null)
        setLedger(null)
        setCostRevision(null)
      }
    }
    if (value.selection.actualOutcomeDatasetRevisionId) {
      const source = await measurements.readDataset(
        scope,
        value.selection.actualOutcomeDatasetRevisionId,
        signal,
      )
      const revision = serverRef('measurementDatasetRevision')
      const fixed = revision
        ? await measurements.readDataset(scope, revision, signal)
        : await measurements.readDatasetHead(scope, source.revision.entityId, signal)
      signal.throwIfAborted()
      if (fixed.revision.entityId !== source.revision.entityId)
        throw new Error('현재 사례와 다른 실적 자료입니다.')
      setDataset(fixed)
      setOutcomeRevision(fixed.revision.id)
    } else {
      setDataset(null)
      setOutcomeRevision(null)
    }
    setReady(true)
  }
  useServerInitialLoad(load, command.run)
  if (!ready)
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <p role="status">관측 원가·실적의 현재 근거를 확인하고 있습니다…</p>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason="현재 자료를 확인하고 있습니다."
          onClick={() => void command.run(load)}
        >
          현재 비교 다시 조회
        </ScreenAction>
      </>
    )
  return (
    <>
      <ScreenPanel title="실적 입력·정정">
        <ScreenNotice title="과거 관측 보존">
          원가와 실적을 새 개정으로 저장한 뒤 새 비교를 고정합니다. 원래 관측과 비교 결과는
          유지됩니다.
        </ScreenNotice>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        {replacements.length > 0 && (
          <ScreenNotice title="정정 자료 확인">
            {replacements.map((r) => (
              <p key={r}>{explainDecisionFollowupReason(r)}</p>
            ))}
            아래 비교는 고정 당시의 결과입니다. 현재 원가·실적을 확인하고 새 비교를 고정해 주세요.
          </ScreenNotice>
        )}
        <ScreenAction
          unavailable={command.busy || costPending || measurementPending}
          onClick={() => void command.run(load)}
        >
          현재 비교 다시 조회
        </ScreenAction>
      </ScreenPanel>
      {ledger ? (
        <PresentationCostEditor
          key={ledger.ledgerId}
          scope={scope}
          initial={ledger}
          onPendingChange={setCostPending}
          onRevision={(v) => {
            setCostRevision(v.revision.id)
            rememberServerRef('followupActualCostLedgerRevision', v.revision.id)
          }}
        />
      ) : missingCostPlan ? (
        <PresentationMissingCostEditor
          key={current.id}
          scope={scope}
          plan={missingCostPlan}
          comparisonId={current.id}
          onPendingChange={setCostPending}
          onCreated={(value) => {
            setLedger(value)
            setCostRevision(value.revision.id)
          }}
        />
      ) : (
        <p>관측 원가가 없어 비용 비교는 미확인입니다.</p>
      )}
      {dataset ? (
        <PresentationMeasurementEditor
          key={dataset.revision.entityId}
          scope={scope}
          initial={dataset}
          onPendingChange={setMeasurementPending}
          onDataset={(v) => setOutcomeRevision(v.revision.id)}
        />
      ) : (
        <p>관측 결과가 없어 완료 기준 비교는 미확인입니다.</p>
      )}
      <ScreenAction
        unavailable={command.busy || costPending || measurementPending}
        unavailableReason="입력 저장·검증과 진행 중인 처리를 마친 뒤 비교를 고정합니다."
        onClick={() =>
          void command.run(async (signal) => {
            const { organizationId, caseId, logicalCommandId, ...selection } = current.selection
            void [organizationId, caseId, logicalCommandId]
            const pins = {
              actualCostLedgerRevisionId: costRevision,
              actualOutcomeDatasetRevisionId: outcomeRevision,
              parentComparisonId: current.id,
            }
            const input = {
              ...selection,
              ...pins,
              producerEventKey: 'presentation-edit:' + command.key('followup-producer', pins),
            }
            const saved = await api.create(
              scope,
              current.caseId,
              input,
              command.key('followup-comparison', input),
              signal,
            )
            const fresh = await api.read(scope, current.caseId, saved.id, signal)
            signal.throwIfAborted()
            if (!recoverable(fresh.currentRestrictions))
              throw new Error('현재 원천 상태로 저장 비교를 변경할 수 없습니다.')
            setReplacements(fresh.currentRestrictions)
            setCurrent(fresh.document)
            rememberServerRef('followupComparison', saved.id)
          })
        }
      >
        현재 원가·실적으로 새 비교 고정
      </ScreenAction>
      <DecisionFollowupComparison result={current.result} />
    </>
  )
}
