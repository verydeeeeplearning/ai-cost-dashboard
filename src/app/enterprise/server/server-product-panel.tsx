'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useWorkspaceShellContext } from './server-workspace-shell-context'
import { ServerProviderInputPanel } from './server-provider-input-panel'
import { ServerProductRevenuePanel } from './server-product-revenue-panel'
import { useRef, useState } from 'react'
import {
  editorNonNegative,
  editorUnitInterval,
  MAX_DECIMAL_TEXT_LENGTH,
} from '@/application/enterprise/ui-number-input'
import type {
  ObservationFields,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import { EnterpriseObservationRecordApiClient } from '@/infrastructure/api-client/enterprise-observation-record-api-client'
import type { Observations } from '@/application/enterprise/use-cases/observations'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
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
  useWorkspaceShellContext(b)
  return <ProductPanel bootstrap={b} />
}
export interface ProductBootstrap {
  readonly scenario: { readonly tca: EnterpriseScope }
  readonly serviceId: string
  readonly planId?: string
  readonly planRevisionId?: string
  readonly measurement: {
    readonly fields: {
      readonly definitionRevisionId: string
      readonly period: EnterprisePeriod
      readonly sourceRevisionId?: string
      readonly mappingRevisionId?: string
      readonly revenueImportId?: string
      readonly revenueEntityId?: string
    }
  }
}
export function ProductPanel({ bootstrap: b }: { readonly bootstrap: ProductBootstrap }) {
  const presentation = usePresentationNavigation()
  const scope = b.scenario.tca,
    [view, setView] = useState<ObservationViewDto | null>(null),
    [head, setHead] = useState<ObservationViewDto | null>(null),
    [preview, setPreview] = useState<Awaited<ReturnType<Observations['commercialPreview']>> | null>(
      null,
    ),
    [currency, setCurrency] = useState('KRW'),
    [price, setPrice] = useState('1000'),
    [demand, setDemand] = useState('20000'),
    [limit, setLimit] = useState('18000'),
    [cost, setCost] = useState('20000000'),
    [costComplete, setCostComplete] = useState(false),
    [supportCost, setSupportCost] = useState(''),
    [incrementalCost, setIncrementalCost] = useState(''),
    [qualityRate, setQualityRate] = useState('0.9'),
    [supportIncluded, setSupportIncluded] = useState(false),
    [includedUnits, setIncludedUnits] = useState('1000'),
    [baseFee, setBaseFee] = useState('0'),
    [discount, setDiscount] = useState('0'),
    [refund, setRefund] = useState('0'),
    [conversion, setConversion] = useState(''),
    [tiers, setTiers] = useState<
      readonly { readonly upTo: string | null; readonly price: string }[]
    >([]),
    [overage, setOverage] = useState<'block' | 'charge'>('block')
  const [fieldError, setFieldError] = useState('')
  const [ready, setReady] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [revenuePending, setRevenuePending] = useState(false)
  const inputs = useRef<Record<string, HTMLInputElement | null>>({})
  const validValues = useRef<Record<string, string>>({
    '완료당 가격 가정': '1000',
    '예상 수요': '20000',
    '상품 처리 한도': '18000',
    '상품 원가 가정': '20000000',
    '지원 비용': '',
    '증분 원가': '',
    '품질 비율': '0.9',
    '포함 제공량': '1000',
    '기본 요금 가정': '0',
    '할인 가정': '0',
    '환불 가정': '0',
  })
  const valid = (label: string, text: string) => {
    const optional = [
      '완료당 가격 가정',
      '예상 수요',
      '상품 처리 한도',
      '지원 비용',
      '증분 원가',
      '품질 비율',
    ].includes(label)
    return text.trim() === ''
      ? optional
      : text.length <= MAX_DECIMAL_TEXT_LENGTH &&
          (label === '품질 비율' ? editorUnitInterval(text) : editorNonNegative(text))
  }
  const fields = [
    ['완료당 가격 가정', price, setPrice],
    ['예상 수요', demand, setDemand],
    ['상품 처리 한도', limit, setLimit],
    ['상품 원가 가정', cost, setCost],
    ['지원 비용', supportCost, setSupportCost],
    ['증분 원가', incrementalCost, setIncrementalCost],
    ['품질 비율', qualityRate, setQualityRate],
    ['포함 제공량', includedUnits, setIncludedUnits],
    ['기본 요금 가정', baseFee, setBaseFee],
    ['할인 가정', discount, setDiscount],
    ['환불 가정', refund, setRefund],
  ] as const
  const validate = () => {
    if (!/^[A-Z]{3}$/.test(currency)) {
      setFieldError('상품 원통화')
      inputs.current['상품 원통화']?.focus()
      return false
    }

    for (const [label, value, set] of fields) {
      if (!valid(label, value)) {
        set(validValues.current[label] ?? '')
        setFieldError(label)
        inputs.current[label]?.focus()
        return false
      }
    }
    setFieldError('')
    return true
  }
  const providerCostLinked =
    view?.revision.recordKind === 'commercial_plan' && !!view.revision.fields.providerInput
  const clearStoredPlan = () => {
    setReady(false)
    if (providerCostLinked) {
      setCost('')
      setCostComplete(false)
      validValues.current['상품 원가 가정'] = ''
    }
    setView(null)
    setHead(null)
    setPreview(null)
  }
  const command = useServerCommand(clearStoredPlan)
  usePresentationEditGuard(dirty, command.busy)
  const restoreStoredPlan = (v: ObservationViewDto) => {
    setView(v)
    setHead(v)
    setReady(true)
    setDirty(false)
    if (v.revision.recordKind === 'commercial_plan') {
      setCurrency(v.revision.fields.currency)
      setPrice(v.revision.fields.price ?? '')
      setDemand(v.revision.fields.demand ?? '')
      setLimit(v.revision.fields.unitLimit ?? '')
      setCost(v.revision.fields.cost.amount)
      setCostComplete(v.revision.fields.cost.complete)
      setSupportCost(v.revision.fields.supportCost ?? '')
      setIncrementalCost(v.revision.fields.incrementalCost ?? '')
      setQualityRate(v.revision.fields.qualityRate ?? '')
      setSupportIncluded(v.revision.fields.cost.supportIncluded)
      setIncludedUnits(v.revision.fields.includedUnits)
      setBaseFee(v.revision.fields.baseFee)
      setDiscount(v.revision.fields.discount)
      setRefund(v.revision.fields.refund)
      setConversion(v.revision.fields.outcomeUnitsPerBillingUnit ?? '')
      setTiers(v.revision.fields.priceTiers ?? [])
      setOverage(v.revision.fields.overagePolicy)
      validValues.current = {
        '완료당 가격 가정': v.revision.fields.price ?? '',
        '예상 수요': v.revision.fields.demand ?? '',
        '상품 처리 한도': v.revision.fields.unitLimit ?? '',
        '상품 원가 가정': v.revision.fields.cost.amount,
        '지원 비용': v.revision.fields.supportCost ?? '',
        '증분 원가': v.revision.fields.incrementalCost ?? '',
        '품질 비율': v.revision.fields.qualityRate ?? '',
        '포함 제공량': v.revision.fields.includedUnits,
        '기본 요금 가정': v.revision.fields.baseFee,
        '할인 가정': v.revision.fields.discount,
        '환불 가정': v.revision.fields.refund,
      }
      setFieldError('')
    }
  }
  const load = async (signal: AbortSignal) => {
    const selected = serverRef('commercialPlan')
    if (presentation && b.planId && selected && selected !== b.planId)
      throw new Error('현재 사례와 다른 상품 참조입니다.')
    const id = b.planId ?? selected
    if (id) {
      const revisionId = presentation
        ? (serverRef('commercialPlanRevision') ?? b.planRevisionId)
        : undefined
      const [v, currentHead] = await Promise.all([
        api.read(scope, 'commercial_plan', id, revisionId, signal),
        api.read(scope, 'commercial_plan', id, undefined, signal),
      ])
      signal.throwIfAborted()
      restoreStoredPlan(v)
      setHead(currentHead)
    } else setReady(!presentation)
  }
  useServerInitialLoad(load, command.run)
  const controlsBusy = command.busy || (!!presentation && revenuePending)
  if ([401, 403, 404].includes(command.errorDetails?.status ?? 0))
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction onClick={() => void command.run(load)}>
          현재 권한으로 상품 다시 조회
        </ScreenAction>
      </>
    )
  return (
    <>
      <div onChangeCapture={() => setDirty(true)}>
        <ScreenPanel title={presentation ? '상품 조건 변경' : '서버 상품 조건'}>
          {presentation && revenuePending && (
            <ScreenNotice title="매출 입력 확인 중">
              매출 입력을 먼저 확정하거나 취소한 뒤 상품 조건을 변경해 주세요. 저장 전 입력은 매출
              자료 다시 조회로 되돌릴 수 있습니다.
            </ScreenNotice>
          )}
          <ScreenNotice
            title={presentation ? '요금·수요·원가 가정' : '사용자 가격 가정 · 합성 수요'}
          >
            청구 단위·포함량·초과 차단과 원가 확인 범위를 기록합니다.{' '}
            {presentation
              ? '예상 결과는 관측 매출과 구분합니다.'
              : '합성 미리보기는 실제 매출이 아닙니다.'}
          </ScreenNotice>
          <ServerCommandErrorView error={command.error} details={command.errorDetails} />
          {fieldError && (
            <p role="alert" id="commercial-field-error">
              {fieldError} 값을 확인해 주세요.{' '}
              {fieldError === '품질 비율'
                ? '0~1 범위가 필요합니다.'
                : '필수 값과 0 이상 소수 입력을 확인해 주세요.'}{' '}
              마지막 유효 입력을 복원했습니다.
            </p>
          )}
          <label className={styles.form}>
            상품 원통화
            <input
              disabled={controlsBusy || !ready}
              value={currency}
              aria-invalid={fieldError === '상품 원통화'}
              ref={(element) => {
                inputs.current['상품 원통화'] = element
              }}
              onChange={(event) => {
                setCurrency(event.target.value.toUpperCase())
                setPreview(null)
                setFieldError('')
              }}
            />
          </label>
          {fields.map(([label, value, set]) => (
            <label className={styles.form} key={label}>
              {presentation && label === '완료당 가격 가정' ? '청구 단위당 가격 가정' : label}
              <input
                value={value}
                inputMode="decimal"
                disabled={controlsBusy || !ready}
                ref={(element) => {
                  inputs.current[label] = element
                }}
                aria-invalid={fieldError === label}
                aria-describedby={fieldError === label ? 'commercial-field-error' : undefined}
                onChange={(event) => {
                  if (valid(label, event.target.value))
                    validValues.current[label] = event.target.value
                  set(event.target.value)
                  setFieldError('')
                  setPreview(null)
                }}
              />
            </label>
          ))}
          {presentation && view?.revision.recordKind === 'commercial_plan' && (
            <>
              <p>
                청구 단위: {view.revision.fields.unit} · 청구 단위와 유효 결과의 대응을 별도로
                확인합니다.
              </p>
              {view.revision.fields.unit !== 'effective_completion' && (
                <label className={styles.form}>
                  청구 단위 1개당 유효 결과 수
                  <input
                    inputMode="decimal"
                    value={conversion}
                    disabled={controlsBusy || !ready}
                    onChange={(e) => {
                      setConversion(e.target.value)
                      setPreview(null)
                    }}
                  />
                </label>
              )}
              {tiers.map((tier, index) => (
                <fieldset key={index} disabled={controlsBusy || !ready}>
                  <legend>사용량 요금 구간 {index + 1}</legend>
                  {tier.upTo !== null ? (
                    <label>
                      누적 사용량 상한
                      <input
                        inputMode="decimal"
                        value={tier.upTo}
                        onChange={(e) => {
                          setTiers(
                            tiers.map((t, i) => (i === index ? { ...t, upTo: e.target.value } : t)),
                          )
                          setPreview(null)
                        }}
                      />
                    </label>
                  ) : (
                    <p>이전 구간을 초과하는 나머지 사용량</p>
                  )}
                  <label>
                    구간 단가 · {index + 1}
                    <input
                      inputMode="decimal"
                      value={tier.price}
                      onChange={(e) => {
                        setTiers(
                          tiers.map((t, i) => (i === index ? { ...t, price: e.target.value } : t)),
                        )
                        setPreview(null)
                      }}
                    />
                  </label>
                </fieldset>
              ))}
            </>
          )}
          <p>
            지원·증분 비용·품질을 비우면 미확인으로 저장합니다. 실제 관측 매출과 실제 고객 지불
            의사는 생성하지 않습니다.
          </p>
          <label className={styles.form}>
            초과 처리 방식
            <select
              disabled={controlsBusy}
              value={overage}
              onChange={(event) => {
                setOverage(event.target.value as typeof overage)
                setPreview(null)
              }}
            >
              <option value="block">처리 한도 차단</option>
              <option value="charge">초과 사용 과금 가정</option>
            </select>
          </label>
          <label className={workspaceStyles.checkboxLabel}>
            <input
              disabled={controlsBusy}
              type="checkbox"
              checked={supportIncluded}
              onChange={(event) => {
                setSupportIncluded(event.target.checked)
                setPreview(null)
              }}
            />{' '}
            지원 비용은 입력 원가에 이미 포함
          </label>
          <label className={workspaceStyles.checkboxLabel}>
            <input
              disabled={controlsBusy}
              type="checkbox"
              checked={costComplete}
              onChange={(e) => {
                setCostComplete(e.target.checked)
                setPreview(null)
              }}
            />
            {presentation ? '입력 범위의 원가 확인' : '합성 범위의 완전 원가 가정 확인'}
          </label>
          <ScreenAction
            unavailableReason={
              controlsBusy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={controlsBusy || !!command.error || !ready}
            onClick={() => {
              if (!validate()) return
              void command.run(async (signal) => {
                let segmentId =
                  view?.revision.recordKind === 'commercial_plan'
                    ? view.revision.segmentRevisionId
                    : serverRef('segmentRevision')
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
                    ...(view?.revision.recordKind === 'commercial_plan'
                      ? view.revision.fields
                      : {}),
                    period:
                      view?.revision.recordKind === 'commercial_plan'
                        ? view.revision.fields.period
                        : b.measurement.fields.period,
                    unit:
                      view?.revision.recordKind === 'commercial_plan'
                        ? view.revision.fields.unit
                        : 'effective_completion',
                    currency,
                    demand: demand.trim() || null,
                    price: price.trim() || null,
                    priceBasis:
                      view?.revision.recordKind === 'commercial_plan'
                        ? view.revision.fields.priceBasis
                        : 'user_assumption',
                    qualityRate: qualityRate.trim() || null,
                    includedUnits,
                    overagePolicy: overage,
                    unitLimit: limit.trim() || null,
                    baseFee,
                    discount,
                    refund,
                    supportCost: supportCost.trim() || null,
                    cost: { amount: cost, complete: costComplete, supportIncluded },
                    incrementalCost: incrementalCost.trim() || null,
                    ...(presentation
                      ? { outcomeUnitsPerBillingUnit: conversion.trim() || null }
                      : {}),
                    ...(tiers.length ? { priceTiers: tiers } : {}),
                    ...(view?.revision.recordKind === 'commercial_plan' &&
                    view.revision.fields.providerInput
                      ? { providerInput: view.revision.fields.providerInput }
                      : {}),
                  },
                }
                const input = {
                  fields,
                  ...(view ? { entityId: view.revision.entityId } : {}),
                  expectedRevisionId: head?.revision.id ?? view?.revision.id ?? null,
                  expectedGeneration: head?.generation ?? view?.generation ?? 0,
                }
                const v = await api.revise(
                  scope,
                  input,
                  command.key('commercial-plan', input),
                  signal,
                )
                signal.throwIfAborted()
                restoreStoredPlan(v)
                setPreview(null)
                rememberServerRef('commercialPlan', v.revision.entityId)
                rememberServerRef('commercialPlanRevision', v.revision.id)
              })
            }}
          >
            상품 조건 개정 저장
          </ScreenAction>
          <ScreenAction
            unavailableReason={
              controlsBusy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={controlsBusy || !view || !ready || (!!presentation && dirty)}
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
              상품 고정 개정 {view.revision.id} · 세대 {view.generation}
              {!presentation && ' · 합성 의존'}
            </p>
          )}
          {preview &&
            view?.revision.recordKind === 'commercial_plan' &&
            preview.planRevisionId === view.revision.id && (
              <div data-testid="commercial-preview">
                <p>상품 고정 조건 {preview.planRevisionId} · 저장 개정으로 계산 · 실제 매출 아님</p>
                <p>
                  지원 비용 가정 {view.revision.fields.supportCost ?? '미확인'} · 원가 포함{' '}
                  {view.revision.fields.cost.supportIncluded ? '예' : '아니오'} · 증분 비용{' '}
                  {view.revision.fields.incrementalCost ?? '미확인'} · 품질{' '}
                  {view.revision.fields.qualityRate ?? '미확인'} · 실제 관측 매출 없음
                </p>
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
                      {preview.result.unitCost ?? '분모 없음'} · 지원 비용{' '}
                      {preview.result.supportStatus}
                    </p>
                  </>
                )}
              </div>
            )}

          <ScreenAction
            unavailableReason={
              controlsBusy
                ? '요청을 처리하고 있습니다.'
                : '필요한 입력과 선행 저장을 확인해 주세요.'
            }
            unavailable={controlsBusy}
            onClick={() => void command.run(load)}
          >
            현재 권한으로 상품 다시 조회
          </ScreenAction>
        </ScreenPanel>
      </div>
      {(!presentation ||
        (view?.revision.recordKind === 'commercial_plan' &&
          !!view.revision.fields.providerInput)) && (
        <ServerProviderInputPanel
          scope={scope}
          period={
            view?.revision.recordKind === 'commercial_plan'
              ? view.revision.fields.period
              : b.measurement.fields.period
          }
          currency={currency}
          commercial={view}
          parentBusy={controlsBusy || (!!presentation && dirty)}
          onCommercial={(saved) => {
            restoreStoredPlan(saved)
            setPreview(null)
          }}
          onAccessFailure={() => {
            if (providerCostLinked) clearStoredPlan()
          }}
        />
      )}
      {view?.revision.recordKind === 'commercial_plan' &&
        b.measurement.fields.sourceRevisionId &&
        b.measurement.fields.mappingRevisionId && (
          <ServerProductRevenuePanel
            key={view.revision.id}
            scope={scope}
            plan={view.revision}
            initialSourceRevisionId={b.measurement.fields.sourceRevisionId}
            mappingRevisionId={b.measurement.fields.mappingRevisionId}
            initialImportId={b.measurement.fields.revenueImportId}
            initialEntityId={b.measurement.fields.revenueEntityId}
            parentBusy={command.busy || (!!presentation && dirty)}
            onPendingChange={presentation ? setRevenuePending : undefined}
          />
        )}
    </>
  )
}
