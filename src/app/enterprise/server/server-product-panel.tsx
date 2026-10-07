'use client'
import { useState } from 'react'
import type {
  ObservationFields,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'
import type { Observations } from '@/application/enterprise/use-cases/observations'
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
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
import workspaceStyles from '@/presentation/enterprise/server-workspace.module.css'
const api = new EnterpriseObservationRecordApiClient(serverWorkspaceApi)
export function ServerProductPanel({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const scope = b.scenario.tca,
    [view, setView] = useState<ObservationViewDto | null>(null),
    [preview, setPreview] = useState<Awaited<ReturnType<Observations['commercialPreview']>> | null>(
      null,
    ),
    [price, setPrice] = useState('1000'),
    [demand, setDemand] = useState('20000'),
    [limit, setLimit] = useState('18000'),
    [cost, setCost] = useState('20000000'),
    [costComplete, setCostComplete] = useState(false)
  const command = useServerCommand(() => {
    setView(null)
    setPreview(null)
  })
  const load = async (signal: AbortSignal) => {
    const id = serverRef('commercialPlan')
    if (id) {
      const v = await api.read(scope, 'commercial_plan', id, undefined, signal)
      signal.throwIfAborted()
      setView(v)
      if (v.revision.recordKind === 'commercial_plan') {
        setPrice(v.revision.fields.price ?? '')
        setDemand(v.revision.fields.demand ?? '')
        setLimit(v.revision.fields.unitLimit ?? '')
        setCost(v.revision.fields.cost.amount)
        setCostComplete(v.revision.fields.cost.complete)
      }
    }
  }
  useServerInitialLoad(load, command.run)
  return (
    <ScreenPanel title="서버 상품 조건">
      <ScreenNotice title="사용자 가격 가정 · 합성 수요">
        청구 단위·포함량·초과 차단과 원가 확인 범위를 기록합니다. 합성 미리보기는 실제 매출이
        아닙니다.
      </ScreenNotice>
      {command.error && <p role="alert">{command.error}</p>}
      <label className={styles.form}>
        완료당 가격 가정
        <input
          value={price}
          onChange={(e) => {
            setPrice(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <label className={styles.form}>
        예상 수요
        <input
          value={demand}
          onChange={(e) => {
            setDemand(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <label className={styles.form}>
        상품 처리 한도
        <input
          value={limit}
          onChange={(e) => {
            setLimit(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <label className={styles.form}>
        상품 원가 가정
        <input
          value={cost}
          onChange={(e) => {
            setCost(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <label className={workspaceStyles.checkboxLabel}>
        <input
          type="checkbox"
          checked={costComplete}
          onChange={(e) => {
            setCostComplete(e.target.checked)
            setPreview(null)
          }}
        />
        합성 범위의 완전 원가 가정 확인
      </label>
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy || !!command.error}
        onClick={() =>
          void command.run(async (signal) => {
            let segmentId = serverRef('segmentRevision')
            if (!segmentId) {
              const fields = {
                recordKind: 'customer_segment' as const,
                serviceId: b.serviceId,
                name: '합성 문의 고객군',
                description: '개인정보 없는 시연 수요 가정',
                syntheticDependency: true,
              }
              const s = await api.revise(
                scope,
                { fields, expectedRevisionId: null, expectedGeneration: 0 },
                command.key('segment', fields),
                signal,
              )
              segmentId = s.revision.id
              rememberServerRef('segmentRevision', segmentId)
            }
            const fields: Extract<ObservationFields, { recordKind: 'commercial_plan' }> = {
              recordKind: 'commercial_plan',
              serviceId: b.serviceId,
              segmentRevisionId: segmentId,
              definitionRevisionId: b.measurement.fields.definitionRevisionId,
              syntheticDependency: true,
              fields: {
                period: b.measurement.fields.period,
                unit: 'effective_completion',
                currency: 'KRW',
                demand,
                price,
                priceBasis: 'user_assumption',
                qualityRate: '0.9',
                includedUnits: '1000',
                overagePolicy: 'block',
                unitLimit: limit,
                baseFee: '0',
                discount: '0',
                refund: '0',
                supportCost: null,
                cost: { amount: cost, complete: costComplete, supportIncluded: false },
                incrementalCost: null,
              },
            }
            const input = {
              fields,
              ...(view ? { entityId: view.revision.entityId } : {}),
              expectedRevisionId: view?.revision.id ?? null,
              expectedGeneration: view?.generation ?? 0,
            }
            const v = await api.revise(scope, input, command.key('commercial-plan', input), signal)
            signal.throwIfAborted()
            setView(v)
            setPreview(null)
            rememberServerRef('commercialPlan', v.revision.entityId)
          })
        }
      >
        상품 조건 개정 저장
      </ScreenAction>
      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy || !view}
        onClick={() =>
          void command.run(async (signal) => {
            if (!view) return
            const p = await api.commercialPreview(scope, view.revision.id, signal)
            signal.throwIfAborted()
            setPreview(p)
          })
        }
      >
        서버 상품 조건 미리보기
      </ScreenAction>
      {view && (
        <p data-testid="commercial-plan-revision">
          상품 고정 개정 {view.revision.id} · 세대 {view.generation} · 합성 의존
        </p>
      )}
      {preview && (
        <div data-testid="commercial-preview">
          <p>상품 고정 조건 {preview.planRevisionId} · 실제 매출 아님</p>
          {preview.result.status === 'unknown' ? (
            <p>미산정 · {preview.result.reasonCode}</p>
          ) : (
            <>
              <p>
                제공 {preview.result.deliveredUnits} {preview.result.unit} · 예상 매출{' '}
                {preview.result.expectedRevenue} {preview.result.currency}
              </p>
              <p>
                범위 차익 {preview.result.scopeMargin} · 단위 원가{' '}
                {preview.result.unitCost ?? '분모 없음'} · 지원 비용 {preview.result.supportStatus}
              </p>
            </>
          )}
        </div>
      )}

      <ScreenAction
        unavailableReason="입력·선행 저장과 현재 처리 상태를 확인해 주세요."
        unavailable={command.busy}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 상품 다시 조회
      </ScreenAction>
    </ScreenPanel>
  )
}
