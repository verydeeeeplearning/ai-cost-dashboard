'use client'
import { useState } from 'react'
import {
  EnterpriseOperationsApiClient,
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
const api = new EnterpriseOperationsApiClient(serverWorkspaceApi)
export function ServerOperationsPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [model, setModel] = useState<OperatingServerView | null>(null),
    [demand, setDemand] = useState<OperatingServerView | null>(null),
    [plan, setPlan] = useState<OperatingServerView | null>(null),
    [q, setQ] = useState('0.7'),
    [limit, setLimit] = useState('18000'),
    [minutes, setMinutes] = useState('1000'),
    [sensitivity, setSensitivity] = useState<OperatingServerSensitivity | null>(null)
  const command = useServerCommand(() => {
    setModel(null)
    setDemand(null)
    setPlan(null)
    setSensitivity(null)
  })
  const read = async (signal: AbortSignal, restoreDraft = false) => {
    for (const [name, kind, set] of [
      ['model', 'operating_model', setModel],
      ['demand', 'demand_policy', setDemand],
      ['redeployment', 'redeployment_plan', setPlan],
    ] as const) {
      const id = serverRef(name)
      if (id) {
        const v = await api.read(scope, kind, id, undefined, signal)
        signal.throwIfAborted()
        set(v)
        if (restoreDraft) {
          if (v.revision.kind === 'operating_model') setQ(v.revision.assisted.acceptedFraction)
          if (v.revision.kind === 'demand_policy') setLimit(v.revision.policy.limit)
          if (v.revision.kind === 'redeployment_plan' && v.revision.plan.events.length)
            setMinutes(v.revision.plan.events.at(-1)!.minutes)
        }
      }
    }
  }
  useServerInitialLoad((signal) => read(signal, true), command.run)
  const saveModel = () =>
    command.run(async (signal) => {
      const fields = {
        ...b.operatingFields,
        assisted: { ...b.operatingFields.assisted, acceptedFraction: q },
      }
      const v = model
        ? await api.revise(
            scope,
            model.identity.id,
            fields,
            model.revision.id,
            model.identity.generation,
            command.key('model-revise', { fields, revision: model.revision.id }),
            signal,
          )
        : await api.create(scope, fields, command.key('model-create', fields), signal)
      signal.throwIfAborted()
      setModel(v)
      rememberServerRef('model', v.identity.id)
      if (!serverRef('modelBaseline')) rememberServerRef('modelBaseline', v.revision.id)
      setSensitivity(null)
    })
  return (
    <ScreenPanel title="서버 운영 공수·수요·재투입">
      <ScreenNotice title="합성 공수 가정 · 실제 서버 개정">
        절약 가능 공수, 수요 정책, 계획 사건을 각각 저장합니다. 실제 실행 근거가 없는 단계는
        실적으로 승격하지 않습니다.
      </ScreenNotice>
      {command.error && <p role="alert">{command.error}</p>}
      <label className={styles.form}>
        수용 비율
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy || !!command.error}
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
      <p>
        API 단가 고정 자료 {b.operatingPriceReference.releaseId} · {b.operatingPriceReference.asOf}{' '}
        · {b.operatingPriceReference.sourceRef} · {b.operatingPriceReference.verification}.
        인건비·추가 비용은 합성 가정 USD 기준입니다.
      </p>
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={
          command.busy ||
          !model ||
          model.revision.kind !== 'operating_model' ||
          !model.revision.pricing
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!model) return
            const baseline = serverRef('modelBaseline') ?? model.revision.id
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
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy || !model}
        onClick={() =>
          void command.run(async (signal) => {
            if (!model) return
            const fields = {
              kind: 'demand_policy' as const,
              name: '합성 초과 대기 정책',
              operatingRevisionId: model.revision.id,
              evidenceRefs: [],
              policy: {
                period: b.operatingFields.assisted.demand.period,
                populationId: b.operatingFields.assisted.demand.populationId,
                unit: b.operatingFields.assisted.demand.unit as 'item',
                limit,
                overflowDisposition: 'queued' as const,
                alternativeQuality: null,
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
          {demand.summary.served} · 대기 {demand.summary.queued} · 실제 한도 변경 전
        </p>
      )}
      <label className={styles.form}>
        재투입 계획 분<input value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </label>
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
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
                  capacityId: b.operatingFields.model.capacities[0]!.id,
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
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy || !plan}
        onClick={() =>
          void command.run(async (signal) => {
            if (!plan) return
            const input = {
              recordId: plan.identity.id,
              expectedRevisionId: plan.revision.id,
              expectedGeneration: plan.identity.generation,
              event: {
                capacitySourceId: b.operatingFields.model.capacities[0]!.capacitySourceId,
                targetServiceId: b.operatingService.service.id,
                targetServiceRevisionId: b.operatingService.revision.id,
                roleId: 'operator',
                minutes,
                stage: 'planned' as const,
                previousEventId: null,
                evidenceRef: null,
                execution: null,
                laborDatasetRevisionId: null,
                claimBasis: 'planned' as const,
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
          <ScreenTable label="서버 재투입 사건" headings={['사건', '단계', '공수']}>
            {plan.revision.plan.events.map((e) => (
              <tr key={e.id}>
                <td>{e.id}</td>
                <td>{e.stage}</td>
                <td>{e.minutes}</td>
              </tr>
            ))}
          </ScreenTable>
        </>
      )}
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy}
        onClick={() => void command.run(read)}
      >
        현재 권한으로 운영 다시 조회
      </ScreenAction>
    </ScreenPanel>
  )
}
