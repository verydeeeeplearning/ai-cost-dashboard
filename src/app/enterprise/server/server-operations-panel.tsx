'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useWorkspaceShellContext } from './server-workspace-shell-context'
import { useState } from 'react'
import {
  EnterpriseOperationsApiClient,
  operatingModelDraft,
  type OperatingServerView,
  type OperatingServerSensitivity,
} from '@/infrastructure/api-client/enterprise-operations-api-client'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import type { DemandPolicy } from '@/domain/enterprise/demand-policy'
import { REDEPLOYMENT_STAGES, type RedeploymentStage } from '@/domain/enterprise/redeployment-plan'
import type { OperatingEventInput } from '@/application/enterprise/use-cases/enterprise-operations'
import type { EnterpriseWire } from '@/infrastructure/api-client/enterprise-wire'
import { Decimal } from '@/domain/value-objects/decimal'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import { calculateAssistedOperatingTime } from '@/domain/enterprise/operating-time'
import {
  presentationLabel,
  presentationScalar,
} from '@/presentation/enterprise/presentation-values'
const api = new EnterpriseOperationsApiClient(serverWorkspaceApi)
export function ServerOperationsPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  useWorkspaceShellContext(b)
  return <OperationsPanel bootstrap={b} />
}
export type OperationsBootstrap = Pick<ServerWorkspaceBootstrap, 'operatingFields'> & {
  readonly scenario: { readonly tca: EnterpriseScope }
  readonly operatingService: {
    readonly service: { readonly id: string }
    readonly revision: { readonly id: string }
  }
  readonly operatingPriceReference?: ServerWorkspaceBootstrap['operatingPriceReference']
  readonly currentReferences?: Readonly<Record<string, string>>
  readonly serviceOptions?: readonly {
    readonly entityId: string
    readonly revisionId: string
    readonly name: string
  }[]
}
export function OperationsPanel({ bootstrap: b }: { readonly bootstrap: OperationsBootstrap }) {
  const presentation = usePresentationNavigation()
  const [ready, setReady] = useState(false)
  const scope = b.scenario.tca,
    [model, setModel] = useState<OperatingServerView | null>(null),
    [demand, setDemand] = useState<OperatingServerView | null>(null),
    [plan, setPlan] = useState<OperatingServerView | null>(null),
    [q, setQ] = useState('0.7'),
    [retryFraction, setRetryFraction] = useState(
      b.operatingFields.assisted.retryPolicy.retryFraction,
    ),
    [limit, setLimit] = useState('18000'),
    [minutes, setMinutes] = useState('1000'),
    [overflow, setOverflow] = useState<DemandPolicy['overflowDisposition']>('queued'),
    [alternativeQuality, setAlternativeQuality] =
      useState<NonNullable<DemandPolicy['alternativeQuality']>>('unknown'),
    [capacityId, setCapacityId] = useState(b.operatingFields.model.capacities[0]!.id),
    [targetServiceId, setTargetServiceId] = useState(b.operatingService.service.id),
    [targetRevisionId, setTargetRevisionId] = useState(b.operatingService.revision.id),
    [stage, setStage] = useState<RedeploymentStage>('planned'),
    [previousEventId, setPreviousEventId] = useState(''),
    [evidenceRevisionId, setEvidenceRevisionId] = useState(''),
    [applicabilityRevisionId, setApplicabilityRevisionId] = useState(''),
    [executionRunId, setExecutionRunId] = useState(''),
    [executionScenarioId, setExecutionScenarioId] = useState(''),
    [executionHash, setExecutionHash] = useState(''),
    [laborRevisionId, setLaborRevisionId] = useState(''),
    [modelLaborRevisionId, setModelLaborRevisionId] = useState(''),
    [sensitivity, setSensitivity] = useState<OperatingServerSensitivity | null>(null)
  const command = useServerCommand(() => {
    setModel(null)
    setDemand(null)
    setPlan(null)
    setSensitivity(null)
  })
  const currentAssisted =
    model?.revision.kind === 'operating_model' ? model.revision.assisted : null
  usePresentationEditGuard(
    ready &&
      !!currentAssisted &&
      (q !== currentAssisted.acceptedFraction ||
        retryFraction !== currentAssisted.retryPolicy.retryFraction),
    command.busy,
  )
  function reference(name: string) {
    const selected = serverRef(name),
      expected = b.currentReferences?.[name]
    if (presentation && expected && selected && selected !== expected)
      throw new Error(
        '현재 사례와 다른 저장 참조입니다. 사례의 업무 조건 변경 메뉴로 다시 열어 주세요.',
      )
    return expected ?? selected
  }
  const read = async (signal: AbortSignal, restoreDraft = false) => {
    for (const [name, kind, set] of [
      ['model', 'operating_model', setModel],
      ['demand', 'demand_policy', setDemand],
      ['redeployment', 'redeployment_plan', setPlan],
    ] as const) {
      const id = reference(name)
      if (id) {
        const v = await api.read(scope, kind, id, undefined, signal)
        signal.throwIfAborted()
        set(v)
        if (restoreDraft) {
          if (v.revision.kind === 'operating_model') {
            setQ(v.revision.assisted.acceptedFraction)
            setRetryFraction(v.revision.assisted.retryPolicy.retryFraction)
            setModelLaborRevisionId(v.revision.laborDatasetRevisionId ?? '')
          }
          if (v.revision.kind === 'demand_policy') {
            setLimit(v.revision.policy.limit)
            setOverflow(v.revision.policy.overflowDisposition)
            setAlternativeQuality(v.revision.policy.alternativeQuality ?? 'unknown')
          }
          if (v.revision.kind === 'redeployment_plan' && v.revision.plan.events.length)
            setMinutes(v.revision.plan.events.at(-1)!.minutes)
        }
      }
    }
    signal.throwIfAborted()
    setReady(true)
  }
  useServerInitialLoad((signal) => read(signal, true), command.run)
  const capacity =
    b.operatingFields.model.capacities.find((cap) => cap.id === capacityId) ??
    b.operatingFields.model.capacities[0]!
  let qValid = false
  try {
    const value = Decimal.parse(q)
    const retry = Decimal.parse(retryFraction)
    qValid =
      !value.isNegative() &&
      value.compare(Decimal.ONE) <= 0 &&
      (!presentation || (!retry.isNegative() && retry.compare(Decimal.ONE) <= 0))
  } catch {
    qValid = false
  }
  const saveModel = (rebase = false) =>
    command.run(async (signal) => {
      const remembered = reference('model')
      const current =
        rebase && remembered
          ? await api.read(scope, 'operating_model', remembered, undefined, signal)
          : (model ??
            (remembered
              ? await api.read(scope, 'operating_model', remembered, undefined, signal)
              : null))
      const baselineRevision = reference('modelBaseline') ?? current?.revision.id
      const prior = current ? operatingModelDraft(current) : b.operatingFields
      const assisted = {
        ...prior.assisted,
        acceptedFraction: q,
        retryPolicy: { ...prior.assisted.retryPolicy, retryFraction },
      }
      const time = calculateAssistedOperatingTime({ scope, ...assisted })
      const times: Readonly<Record<string, string>> = {
        review: time.reviewMinutes.toString(),
        'accepted-adjustment': time.acceptedAdjustmentMinutes.toString(),
        fallback: time.fallbackMinutes.toString(),
        operations: time.operationsMinutes.toString(),
      }
      const fields = {
        ...prior,
        laborDatasetRevisionId: modelLaborRevisionId || null,
        assisted,
        ...(presentation
          ? {
              model: {
                ...prior.model,
                assignments: prior.model.assignments.map((a) => ({
                  ...a,
                  minutes: times[a.stepId] ?? a.minutes,
                })),
                retryPolicies: prior.model.retryPolicies.map((r) =>
                  r.id === assisted.retryPolicy.id ? assisted.retryPolicy : r,
                ),
              },
            }
          : {}),
      }
      const v = current
        ? await api.revise(
            scope,
            current.identity.id,
            fields,
            current.revision.id,
            current.identity.generation,
            command.key('model-revise', { fields, revision: current.revision.id }),
            signal,
          )
        : await api.create(scope, fields, command.key('model-create', fields), signal)
      signal.throwIfAborted()
      setModel(v)
      rememberServerRef('model', v.identity.id)
      if (!reference('modelBaseline'))
        rememberServerRef('modelBaseline', baselineRevision ?? v.revision.id)
      setSensitivity(null)
    })
  if ([401, 403, 404].includes(command.errorDetails?.status ?? 0))
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction onClick={() => void command.run((signal) => read(signal, true))}>
          현재 권한으로 업무 다시 조회
        </ScreenAction>
      </>
    )
  return (
    <ScreenPanel title={presentation ? '업무 운영' : '서버 운영 공수·수요·재투입'}>
      <ScreenNotice title={presentation ? '공수·수요 가정' : '합성 공수 가정 · 실제 서버 개정'}>
        절약 가능 공수, 수요 정책, 계획 사건을 각각 저장합니다. 실제 실행 근거가 없는 단계는
        실적으로 승격하지 않습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(read)}
        onRetry={command.retry}
        onRebase={() => void saveModel(true)}
        onCancel={() => {
          setQ(
            model?.revision.kind === 'operating_model'
              ? model.revision.assisted.acceptedFraction
              : b.operatingFields.assisted.acceptedFraction,
          )
          void command.run(read)
        }}
      />
      <label className={styles.form}>
        수용 비율
        <input
          value={q}
          disabled={!!presentation && (!ready || command.busy)}
          aria-invalid={!qValid}
          aria-describedby={!qValid ? 'operating-q-error' : undefined}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {presentation && (
        <label className={styles.form}>
          재시도 비율
          <input
            disabled={!ready || command.busy}
            value={retryFraction}
            onChange={(e) => setRetryFraction(e.target.value)}
          />
        </label>
      )}
      {!qValid && (
        <p role="alert" id="operating-q-error">
          수용 비율은 0~1의 10진수로 입력해 주세요. 미확인은 0과 다릅니다.
        </p>
      )}
      <label className={styles.form}>
        운영 공수 근거 고정 dataset 개정
        <input
          value={modelLaborRevisionId}
          onChange={(event) => setModelLaborRevisionId(event.target.value)}
        />
      </label>
      <p>
        같은 업무·기간·역할의 공수 dataset을 서버에서 재확인합니다. 미입력 가정은 observed 공수로
        승격하지 않습니다.
      </p>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !!command.error || !qValid || (!!presentation && !ready)}
        onClick={() => void saveModel()}
      >
        운영 공수 개정 저장
      </ScreenAction>
      {model && (
        <p data-testid="operating-revision">
          운영 개정 {model.revision.id} · 세대 {model.identity.generation} ·{' '}
          {'time' in model.summary
            ? `순공수 ${model.summary.time.netMinutes}분 · 재투입 가능 ${model.summary.availableRedeploymentMinutes}분 · 금전 손익분기 미산정`
            : ''}
        </p>
      )}
      {presentation && model && 'time' in model.summary && (
        <dl>
          {Object.entries(model.summary.time).map(([key, value]) => (
            <div key={key}>
              <dt>{presentationLabel(key)}</dt>
              <dd>{presentationScalar(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>
        {b.operatingPriceReference ? (
          <>
            API 단가 고정 자료 {b.operatingPriceReference.releaseId} ·{' '}
            {b.operatingPriceReference.asOf} · {b.operatingPriceReference.sourceRef} ·{' '}
            {b.operatingPriceReference.verification}.
          </>
        ) : (
          '계산에는 이 운영 모델에 저장한 단가와 시간 가정을 사용합니다.'
        )}
        {presentation
          ? '인건비와 추가 비용은 저장한 입력의 단위·통화를 따릅니다. 공수 차이는 현금 절감과 구분합니다.'
          : '인건비·추가 비용은 합성 가정 USD 기준입니다.'}
      </p>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={
          command.busy ||
          !model ||
          model.revision.kind !== 'operating_model' ||
          !model.revision.pricing
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!model) return
            const baseline = reference('modelBaseline') ?? model.revision.id
            const input = {
              revisionIds: [...new Set([baseline, model.revision.id])],
              baselineRevisionId: baseline,
              scenarios: [
                {
                  id: 'monthly-fixed-demand',
                  demand: b.operatingFields.assisted.demand,
                  exchangeRate: '1',
                  sourceCurrency: 'USD',
                  reportCurrency: 'USD',
                },
              ],
            }
            const v = await api.sensitivity(scope, input, signal)
            signal.throwIfAborted()
            setSensitivity(v)
          })
        }
      >
        고정 운영 개정 민감도 미리보기
      </ScreenAction>
      {sensitivity && (
        <ScreenTable
          label="서버 운영 민감도"
          headings={['시나리오', '고정 대안', '조건부 비용', '기준 차이']}
        >
          {sensitivity.scenarios.flatMap((s) =>
            s.alternatives.map((a) => (
              <tr key={s.id + a.id}>
                <td>{s.id}</td>
                <td>{a.id}</td>
                <td>
                  {a.cost.amount} {a.cost.currency}
                </td>
                <td>{a.differenceFromBaseline.amount}</td>
              </tr>
            )),
          )}
        </ScreenTable>
      )}
      <label className={styles.form}>
        수요 한도
        <input value={limit} onChange={(e) => setLimit(e.target.value)} />
      </label>
      <label className={styles.form}>
        초과 처리 방식
        <select
          value={overflow}
          onChange={(event) => setOverflow(event.target.value as typeof overflow)}
        >
          <option value="queued">대기</option>
          <option value="rejected">거절</option>
          <option value="alternative">대체 처리</option>
        </select>
      </label>
      {overflow === 'alternative' && (
        <label className={styles.form}>
          대체 품질 영향
          <select
            value={alternativeQuality}
            onChange={(event) =>
              setAlternativeQuality(event.target.value as typeof alternativeQuality)
            }
          >
            <option value="equivalent">동등 가정</option>
            <option value="different">품질 다름</option>
            <option value="unknown">품질 미확인</option>
          </select>
        </label>
      )}
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !model}
        onClick={() =>
          void command.run(async (signal) => {
            if (!model) return
            const fields = {
              kind: 'demand_policy' as const,
              name: `합성 초과 ${overflow} 정책`,
              operatingRevisionId: model.revision.id,
              evidenceRefs: [],
              policy: {
                period: b.operatingFields.assisted.demand.period,
                populationId: b.operatingFields.assisted.demand.populationId,
                unit: b.operatingFields.assisted.demand.unit as 'item',
                limit,
                overflowDisposition: overflow,
                alternativeQuality: overflow === 'alternative' ? alternativeQuality : null,
              },
            }
            const v = demand
              ? await api.revise(
                  scope,
                  demand.identity.id,
                  fields,
                  demand.revision.id,
                  demand.identity.generation,
                  command.key('demand-revise', { fields, revision: demand.revision.id }),
                  signal,
                )
              : await api.create(scope, fields, command.key('demand-create', fields), signal)
            signal.throwIfAborted()
            setDemand(v)
            rememberServerRef('demand', v.identity.id)
          })
        }
      >
        수요 정책 개정 저장
      </ScreenAction>
      {demand && 'requested' in demand.summary && (
        <p data-testid="demand-revision">
          수요 개정 {demand.revision.id} · 요청 {demand.summary.requested} · 처리{' '}
          {demand.summary.served} · 대기 {demand.summary.queued} · 거절 {demand.summary.rejected} ·
          대체 {demand.summary.alternative} · 품질 {demand.summary.qualityImpact} · 실제 한도 변경
          전
        </p>
      )}
      <label className={styles.form}>
        재투입 원천 용량
        <select value={capacityId} onChange={(event) => setCapacityId(event.target.value)}>
          {b.operatingFields.model.capacities.map((cap) => (
            <option key={cap.id} value={cap.id}>
              {presentation ? cap.roleId : `${cap.capacitySourceId} · ${cap.roleId}`}
            </option>
          ))}
        </select>
      </label>
      <p>
        재투입 역할 {capacity.roleId} · 원천 {capacity.capacitySourceId} · 기간{' '}
        {b.operatingFields.model.period.start} ~ {b.operatingFields.model.period.end}. 단계별 동일
        공수를 합산하지 않습니다.
      </p>
      {presentation && b.serviceOptions ? (
        <label className={styles.form}>
          재투입 대상 업무
          <select
            value={targetServiceId}
            disabled={command.busy}
            onChange={(event) => {
              const selected = b.serviceOptions!.find((v) => v.entityId === event.target.value)
              if (selected) {
                setTargetServiceId(selected.entityId)
                setTargetRevisionId(selected.revisionId)
              }
            }}
          >
            {b.serviceOptions.map((v) => (
              <option key={v.entityId} value={v.entityId}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          {' '}
          <label className={styles.form}>
            재투입 대상 업무 ID
            <input
              value={targetServiceId}
              onChange={(event) => setTargetServiceId(event.target.value)}
            />
          </label>
          <label className={styles.form}>
            재투입 대상 고정 개정 ID
            <input
              value={targetRevisionId}
              onChange={(event) => setTargetRevisionId(event.target.value)}
            />
          </label>
        </>
      )}
      <label className={styles.form}>
        재투입 단계
        <select
          value={stage}
          onChange={(event) => setStage(event.target.value as RedeploymentStage)}
        >
          {REDEPLOYMENT_STAGES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {stage !== 'planned' && (
        <>
          <label className={styles.form}>
            이전 단계 사건
            <select
              value={previousEventId}
              onChange={(event) => setPreviousEventId(event.target.value)}
            >
              <option value="">선택 필요</option>
              {plan?.revision.kind === 'redeployment_plan' &&
                plan.revision.plan.events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.stage} · {event.minutes}분 · {event.id}
                  </option>
                ))}
            </select>
          </label>
          <label className={styles.form}>
            재투입 고정 근거 ID
            <input
              value={evidenceRevisionId}
              onChange={(event) => setEvidenceRevisionId(event.target.value)}
            />
          </label>
          <label className={styles.form}>
            재투입 근거 적용 개정 ID
            <input
              value={applicabilityRevisionId}
              onChange={(event) => setApplicabilityRevisionId(event.target.value)}
            />
          </label>
        </>
      )}
      {(stage === 'executed' || stage === 'observed') && (
        <>
          <label className={styles.form}>
            합성 실행 계산 ID
            <input
              value={executionRunId}
              onChange={(event) => setExecutionRunId(event.target.value)}
            />
          </label>
          <label className={styles.form}>
            합성 실행 시나리오 개정 ID
            <input
              value={executionScenarioId}
              onChange={(event) => setExecutionScenarioId(event.target.value)}
            />
          </label>
          <label className={styles.form}>
            합성 실행 결과 SHA-256
            <input
              value={executionHash}
              onChange={(event) => setExecutionHash(event.target.value)}
            />
          </label>
        </>
      )}
      {stage === 'observed' && (
        <label className={styles.form}>
          고정 합성 공수 dataset 개정 ID
          <input
            value={laborRevisionId}
            onChange={(event) => setLaborRevisionId(event.target.value)}
          />
        </label>
      )}
      {stage !== 'planned' && (
        <ScreenNotice title="합성 단계 근거 확인">
          현재 조직·같은 업무·역할·기간의 저장 근거를 서버가 검증합니다. 실제 실행 reader가 없으므로
          실제 관측·실현 급여 절감으로 저장하지 않습니다.
        </ScreenNotice>
      )}
      <label className={styles.form}>
        재투입 계획 분<input value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </label>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !model || !!plan}
        onClick={() =>
          void command.run(async (signal) => {
            if (!model || !('availableRedeploymentMinutes' in model.summary)) return
            const fields = {
              kind: 'redeployment_plan' as const,
              name: '합성 재투입 계획',
              operatingRevisionId: model.revision.id,
              evidenceRefs: [],
              sources: [
                {
                  capacityId: capacity.id,
                  minutes: model.summary.availableRedeploymentMinutes,
                },
              ],
            }
            const v = await api.create(scope, fields, command.key('plan', fields), signal)
            signal.throwIfAborted()
            setPlan(v)
            rememberServerRef('redeployment', v.identity.id)
          })
        }
      >
        재투입 계획 저장
      </ScreenAction>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !plan}
        onClick={() =>
          void command.run(async (signal) => {
            if (!plan) return
            const input: EnterpriseWire<Omit<OperatingEventInput, 'scope'>> = {
              recordId: plan.identity.id,
              expectedRevisionId: plan.revision.id,
              expectedGeneration: plan.identity.generation,
              event: {
                capacitySourceId: capacity.capacitySourceId,
                targetServiceId,
                targetServiceRevisionId: targetRevisionId,
                roleId: capacity.roleId,
                minutes,
                stage,
                previousEventId: stage === 'planned' ? null : previousEventId || null,
                evidenceRef:
                  stage === 'planned'
                    ? null
                    : {
                        ...scope,
                        scope: 'organization',
                        dataType: 'telemetry',
                        revisionId: evidenceRevisionId,
                        applicabilityRevisionId,
                      },
                execution:
                  stage === 'executed' || stage === 'observed'
                    ? {
                        kind: 'calculation_run',
                        calculationRunId: executionRunId,
                        scenarioRevisionId: executionScenarioId,
                        resultHash: executionHash,
                      }
                    : null,
                laborDatasetRevisionId: stage === 'observed' ? laborRevisionId || null : null,
                claimBasis: stage === 'planned' ? 'planned' : 'synthetic',
              },
            }
            const v = await api.appendEvent(scope, input, command.key('event', input), signal)
            signal.throwIfAborted()
            setPlan(v)
          })
        }
      >
        재투입 계획 사건 저장
      </ScreenAction>
      {plan && plan.revision.kind === 'redeployment_plan' && (
        <>
          <p data-testid="redeployment-revision">
            재투입 개정 {plan.revision.id} · 세대 {plan.identity.generation} · 실제 관측 없음
          </p>
          <ScreenTable
            label="서버 재투입 사건"
            headings={['사건', '단계', '공수', '역할·원천·대상']}
          >
            {plan.revision.plan.events.map((e) => (
              <tr key={e.id}>
                <td>{e.id}</td>
                <td>{e.stage}</td>
                <td>{e.minutes}</td>
                <td>
                  {e.roleId} · {e.capacitySourceId} · {e.targetServiceId}
                </td>
              </tr>
            ))}
          </ScreenTable>
        </>
      )}
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy}
        onClick={() => void command.run(read)}
      >
        현재 권한으로 운영 다시 조회
      </ScreenAction>
    </ScreenPanel>
  )
}
