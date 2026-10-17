'use client'
import { useEffect, useRef, useState } from 'react'
import { usePresentationNavigation } from '@/presentation/enterprise/presentation-navigation-context'
import {
  EnterpriseInvestmentWorkflowsApiClient,
  type InvestmentContractTransition,
} from '@/infrastructure/api-client/enterprise-investment-workflows-api-client'
import type { InvestmentServerView } from '@/infrastructure/api-client/enterprise-investment-api-client'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ContractTransitionPreviewResult } from '@/application/enterprise/dtos/contract-transition-preview'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { serverWorkspaceApi } from './server-workspace-session'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseInvestmentWorkflowsApiClient(serverWorkspaceApi)
type Contract = Extract<
  InvestmentServerView['revision'],
  { readonly paymentEvents: readonly unknown[] }
>
type Amount = ContractTransitionPreviewResult['cash']['switchOutflow']
function amount(value: Amount) {
  if ('amount' in value) return `${formatScreenAmount(value.amount)} ${value.currency}`
  if (value.status === 'calculated')
    return `${formatScreenAmount(value.value.amount)} ${value.value.currency}`
  if (value.status === 'not_applicable') return '적용할 비교 기간 없음'
  return `미산정 · ${value.reasonCode}${value.knownPartial ? ` · 확인 부분 ${formatScreenAmount(value.knownPartial.amount)} ${value.knownPartial.currency}` : ''}`
}
/** 공통 조립에서 고정 contract prop으로 mount한다. 결과·권한·금액을 로컬 저장하지 않는다. */
export function ServerContractTransitionPanel({
  scope,
  contract,
  parentBusy = false,
  options,
  initialAsOf,
}: {
  readonly scope: EnterpriseScopeDto
  readonly contract: Contract
  readonly parentBusy?: boolean
  readonly options?: readonly Contract[]
  readonly initialAsOf?: string
}) {
  const presentation = usePresentationNavigation()
  const counterpart = options?.find((v) => v.entityId !== contract.entityId)
  const [asOf, setAsOf] = useState(initialAsOf ?? contract.effectivePeriod.start),
    [keepId, setKeepId] = useState(contract.entityId),
    [keepRevision, setKeepRevision] = useState(contract.id),
    [changeId, setChangeId] = useState(counterpart?.entityId ?? ''),
    [changeRevision, setChangeRevision] = useState(counterpart?.id ?? ''),
    [retainKeep, setRetainKeep] = useState(true)
  const [result, setResult] = useState<{
      key: string
      document: InvestmentContractTransition
    } | null>(null),
    [busy, setBusy] = useState(false),
    [scheduled, setScheduled] = useState(false),
    [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    sequence = useRef(0),
    running = useRef(false),
    hasRequested = useRef(false)
  useEffect(
    () => () => {
      sequence.current++
      controller.current?.abort()
      if (timer.current) clearTimeout(timer.current)
    },
    [scope.organizationId, scope.dataMode, contract.id],
  )
  const input = (date: string) => ({
    currency: contract.currency,
    period: contract.effectivePeriod,
    asOf: date,
    keep: [{ entityId: keepId, revisionId: keepRevision }],
    change: [
      ...(retainKeep && keepId !== changeId
        ? [{ entityId: keepId, revisionId: keepRevision }]
        : []),
      { entityId: changeId, revisionId: changeRevision },
    ],
  })
  const key = (date: string) => JSON.stringify({ scope, ...input(date) })
  const invalidate = () => {
    sequence.current++
    controller.current?.abort()
    controller.current = null
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setScheduled(false)
    running.current = false
    setBusy(false)
    setResult(null)
    setError('')
  }
  const preview = async (date = asOf) => {
    if (
      running.current ||
      parentBusy ||
      !keepId ||
      !keepRevision ||
      !changeId ||
      !changeRevision ||
      !date
    )
      return
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setScheduled(false)
    running.current = true
    hasRequested.current = true
    const requestSequence = ++sequence.current,
      abort = new AbortController(),
      requestKey = key(date)
    controller.current = abort
    setBusy(true)
    setResult(null)
    setError('')
    try {
      const document = await api.contractTransition(scope, input(date), abort.signal)
      abort.signal.throwIfAborted()
      if (requestSequence !== sequence.current) return
      if (document.result.asOf !== date || document.persisted || document.authorizationCreated)
        throw new Error('같은 전환 시점의 계산 미리보기를 다시 확인해 주세요.')
      setResult({ key: requestKey, document })
    } catch (e) {
      if (!abort.signal.aborted && requestSequence === sequence.current) {
        setResult(null)
        setError(
          e instanceof PlatformApiError
            ? `${e.code} · 현재 권한과 고정 계약을 확인해 주세요.`
            : e instanceof Error
              ? e.message
              : '미리보기 실패',
        )
      }
    } finally {
      if (requestSequence === sequence.current) {
        running.current = false
        setBusy(false)
      }
    }
  }
  const dateChange = (date: string) => {
    setAsOf(date)
    invalidate()
    if (hasRequested.current) {
      setScheduled(true)
      timer.current = setTimeout(() => {
        setScheduled(false)
        void preview(date)
      }, 250)
    }
  }
  const refChange = (change: () => void) => {
    change()
    invalidate()
    hasRequested.current = false
  }
  const document = result?.key === key(asOf) ? result.document : null
  const ready = !!asOf && !!keepId && !!keepRevision && !!changeId && !!changeRevision
  return (
    <ScreenPanel title="계약 전환 시점 비교">
      <ScreenNotice title="같은 고정 계약을 비교합니다">
        전환 이후 비교 구간의 현금·기간 원가·잔여 의무·중복 운영을 함께 다시 계산합니다. 고정
        지급일·금액과 이미 지급한 금액은 변경하지 않습니다.
      </ScreenNotice>
      <label className={styles.form}>
        전환 시점 (ISO)
        <input value={asOf} onChange={(e) => dateChange(e.target.value)} disabled={parentBusy} />
      </label>
      {options ? (
        <>
          <label className={styles.form}>
            유지 계약
            <select
              value={keepId}
              disabled={parentBusy}
              onChange={(event) =>
                refChange(() => {
                  const v = options.find((c) => c.entityId === event.target.value)
                  if (v) {
                    setKeepId(v.entityId)
                    setKeepRevision(v.id)
                  }
                })
              }
            >
              {options.map((v) => (
                <option key={v.id} value={v.entityId}>
                  {v.name} · 개정 {v.revisionNo}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.form}>
            전환 계약
            <select
              value={changeId}
              disabled={parentBusy}
              onChange={(event) =>
                refChange(() => {
                  const v = options.find((c) => c.entityId === event.target.value)
                  if (v) {
                    setChangeId(v.entityId)
                    setChangeRevision(v.id)
                  }
                })
              }
            >
              <option value="">비교할 계약을 선택하세요</option>
              {options.map((v) => (
                <option key={v.id} value={v.entityId}>
                  {v.name} · 개정 {v.revisionNo}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          {' '}
          <label className={styles.form}>
            유지 계약 ID
            <input
              value={keepId}
              onChange={(e) => refChange(() => setKeepId(e.target.value))}
              disabled={parentBusy}
            />
          </label>
          <label className={styles.form}>
            유지 계약 고정 개정
            <input
              value={keepRevision}
              onChange={(e) => refChange(() => setKeepRevision(e.target.value))}
              disabled={parentBusy}
            />
          </label>
          <label className={styles.form}>
            전환 계약 ID
            <input
              value={changeId}
              onChange={(e) => refChange(() => setChangeId(e.target.value))}
              disabled={parentBusy}
            />
          </label>
          <label className={styles.form}>
            전환 계약 고정 개정
            <input
              value={changeRevision}
              onChange={(e) => refChange(() => setChangeRevision(e.target.value))}
              disabled={parentBusy}
            />
          </label>
        </>
      )}
      <label>
        <input
          type="checkbox"
          checked={retainKeep}
          onChange={(e) => refChange(() => setRetainKeep(e.target.checked))}
          disabled={parentBusy}
        />{' '}
        기존 계약의 고정 지급·의무를 전환 조건에도 포함
      </label>
      <ScreenAction
        unavailable={!ready || busy || parentBusy}
        unavailableReason="유지·전환 고정 계약과 시점을 확인해 주세요."
        onClick={() => void preview()}
      >
        전환 영향 미리보기
      </ScreenAction>
      {busy && <p role="status">같은 고정 입력으로 네 지표를 다시 계산하고 있습니다.</p>}
      {(busy || scheduled) && (
        <ScreenAction
          onClick={() => {
            invalidate()
            hasRequested.current = false
          }}
        >
          미리보기 취소
        </ScreenAction>
      )}
      {error && <p role="alert">{error} · 입력은 보존했습니다.</p>}
      {document && (
        <section aria-label="전환 영향 결과" data-testid="contract-transition-result">
          <p>
            전환 시점 {document.result.asOf} ·{' '}
            {document.result.comparisonPeriod
              ? `${document.result.comparisonPeriod.start} ~ ${document.result.comparisonPeriod.end}`
              : '남은 비교 기간 없음'}{' '}
            · {contract.effectivePeriod.timeZone}
          </p>
          {document.result.syntheticDependency && (
            <p>
              {presentation
                ? '입력한 계약 가정에 따른 미리보기이며 체결·지급 기록과 구분합니다.'
                : '합성·가정 자료에 의존한 계산 미리보기입니다.'}
            </p>
          )}
          <ScreenTable label="같은 전환 시점의 네 지표" headings={['지표', '유지', '전환']}>
            <tr data-testid="transition-cash">
              <th scope="row">현금 유출</th>
              <td>{amount(document.result.cash.keepOutflow)}</td>
              <td>{amount(document.result.cash.switchOutflow)}</td>
            </tr>
            <tr data-testid="transition-period-cost">
              <th scope="row">기간 원가</th>
              <td>{amount(document.result.periodCosts.keep)}</td>
              <td>{amount(document.result.periodCost)}</td>
            </tr>
            <tr data-testid="transition-obligations">
              <th scope="row">미지급 의무 · 확인/가정</th>
              <td>
                {amount(document.result.keepObligations.confirmed)} /{' '}
                {amount(document.result.keepObligations.hypothetical)}
              </td>
              <td>
                {amount(document.result.changeObligations.confirmed)} /{' '}
                {amount(document.result.changeObligations.hypothetical)}
              </td>
            </tr>
            <tr data-testid="transition-overlap">
              <th scope="row">중복 운영 검토</th>
              <td>기존 고정 서비스 기간</td>
              <td>{document.result.overlap.hours}시간 · 고정 계약 서비스 기간 교집합</td>
            </tr>
          </ScreenTable>
          <p>
            전환 이후 예정 의무 · 확인 {amount(document.result.changeObligations.futureConfirmed)} /
            가정 {amount(document.result.changeObligations.futureHypothetical)}
          </p>
          <p>
            매몰 지급 · 유지 {amount(document.result.sunk.keep)} / 전환{' '}
            {amount(document.result.sunk.change)}
          </p>
          <p>
            중복 기간은 고정 계약 조건의 비교이며 실제 중복 실행 기록이 아닙니다. 미확인 인식
            정책이나 지급 시점은 미산정으로 남깁니다.
          </p>
          {document.result.missingObligations.length > 0 && (
            <p role="alert">
              전환 목록에 빠진 기존 미지급 의무 {document.result.missingObligations.length}건을
              보존했습니다. 현금 절감 판단은 보류합니다.
            </p>
          )}
          <details>
            <summary>고정 계약·계산 근거</summary>
            <p>
              유지 {keepRevision} · 전환 {changeRevision}
            </p>
            <p>계산 지문 {document.fingerprint}</p>
            <p>계산 미리보기 · 저장·승인·계약 체결·지급 기록 없음</p>
          </details>
        </section>
      )}
    </ScreenPanel>
  )
}
