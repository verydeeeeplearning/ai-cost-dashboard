'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { downloadFile } from '../download-file'
import {
  ACTUAL_BUDGET_AMOUNT_LABELS,
  ACTUAL_COMPONENT_ORDER as ACTUAL_COMPONENTS,
  ACTUAL_COST_KIND_ORDER as ACTUAL_COST_KINDS,
  ACTUAL_COMPLETENESS_LABELS,
  ACTUAL_COMPONENT_LABELS,
  ACTUAL_COST_KIND_LABELS,
  ACTUAL_COVERAGE_LABELS,
  ACTUAL_REASON_LABELS,
  ACTUAL_STATUS_LABELS,
  actualRateText,
  actualScopeText,
} from '@/application/mappers/actuals-export'
import type {
  ActualComponent,
  ActualCostKind,
  ActualPeriodMappingDto,
  ActualsSummaryDto,
  PeriodActualsDto as PeriodActuals,
} from '@/application/platform/dtos/actuals'
import { platformScreenError } from '@/presentation/platform/platform-error'
import {
  formatLocalDateTime,
  formatMoneyFull,
  formatPercent,
} from '@/presentation/view-models/format'
import { PlatformTable } from './platform-table'
import projectStyles from './platform-projects.module.css'
import styles from './budget-actuals.module.css'

/** 비교할 수 있는 승인 예산이다. periods는 승인 금액의 기간 순서다. */
export interface ActualsBaselineOption {
  readonly id: string
  readonly label: string
  readonly periods: readonly { readonly periodId: string; readonly label: string }[]
  readonly calculationCurrency: string
  readonly displayCurrency: string
}

export interface ActualsSelection {
  readonly baselineId: string | null
  readonly periodMappingId: string | null
  readonly costKind: ActualCostKind
}

/** M11 요청 본문이다. */
export interface ActualPeriodsInput {
  readonly baselineId: string
  readonly expectedMappingId: string | null
  readonly periods: readonly {
    readonly periodId: string
    readonly start: string
    readonly end: string
  }[]
  readonly costScope: {
    readonly components: readonly ActualComponent[]
    readonly coverage: 'full' | 'partial'
  }
  readonly conversionPolicy: {
    readonly budgetAmounts: 'calculation' | 'display'
    readonly rate: {
      readonly from: string
      readonly to: string
      readonly rate: string
      readonly asOf: string
    } | null
  }
}

export interface BudgetActualsScreenProps {
  readonly projectId: string
  readonly projectName: string
  readonly baselines: readonly ActualsBaselineOption[]
  readonly selection: ActualsSelection
  /** 선택한 예산의 기간 대응이다. 최근에 만든 대응부터다. */
  readonly periodMappings: readonly ActualPeriodMappingDto[]
  /** 선택한 조건의 실적이다. 기간 대응이 없거나 불러오는 중이면 null이다. */
  readonly summary: ActualsSummaryDto | null
  readonly loading?: boolean
  readonly error?: string | null
  readonly notice?: string | null
  readonly canRead?: boolean
  readonly canManageBilling?: boolean
  /** 예산 승인과 실적 읽기 권한이 모두 있으면 true다. */
  readonly canCreatePeriods: boolean
  readonly onSelect: (selection: ActualsSelection) => void
  readonly onCreatePeriods: (input: ActualPeriodsInput) => Promise<void>
  readonly onExport?: (format: 'csv' | 'json', summary: ActualsSummaryDto) => Promise<ExportedFile>
  readonly onRetry?: () => void
}

/** 실적 자료의 통화다. 공급업체 비용 API와 공통 CSV는 USD가 기본이므로, 환산 입력은 USD 기준이다. */
const ACTUAL_CURRENCY = 'USD'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const RATE = /^\d{1,12}(?:\.\d{1,12})?$/
const DAY_MS = 86_400_000

/** [start, end)의 표시다. 종료일은 포함하지 않으므로 전날까지로 표시한다. */
function rangeText(start: string, end: string): string {
  const last = new Date(Date.parse(`${end}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10)
  return `${start} ~ ${last}`
}

const money = (amount: string | null, currency: string) =>
  amount === null ? null : formatMoneyFull({ amount, currency })
const moneyList = (items: readonly { readonly currency: string; readonly amount: string }[]) =>
  items.map(({ currency, amount }) => `${currency} ${amount}`).join(', ')

function reasonText(period: PeriodActuals): string {
  return period.reasons
    .map((reason) =>
      reason === 'MISSING_DAYS'
        ? `${ACTUAL_REASON_LABELS[reason]} ${period.missingDays}일`
        : ACTUAL_REASON_LABELS[reason],
    )
    .join(', ')
}

/** 실적이 예산의 몇 %인지 막대 길이로 표시한다. 금액이 없으면 막대를 그리지 않는다. */
function Bar({ period }: { readonly period: PeriodActuals }) {
  if (period.converted === null) return <span>-</span>
  const budget = Number(period.budget)
  const actual = Number(period.converted)
  const ratio = budget > 0 ? Math.min(actual / budget, 1) : actual > 0 ? 1 : 0
  return (
    <span className={styles.bar} data-over={budget > 0 && actual > budget ? 'true' : 'false'}>
      <span style={{ width: `${Math.max(ratio, 0) * 100}%` }} />
    </span>
  )
}

/**
 * 프로젝트의 예산 대비 실적 화면이다(2C 7-9). 승인 예산·기간 날짜·비용 종류를 선택하고, 요약·기간 표·막대·내려받기가 같은
 * DTO를 사용한다. 자료 없음·일부 자료·기간 중은 0원으로 표시하지 않고, 승인 예산의 기간을 실제 연도로 바꾸지 않는다.
 */
export function BudgetActualsScreen(props: BudgetActualsScreenProps) {
  const baseline = props.baselines.find(({ id }) => id === props.selection.baselineId) ?? null
  const [creating, setCreating] = useState(false)
  const select = (next: Partial<ActualsSelection>) =>
    props.onSelect({ ...props.selection, ...next })

  return (
    <div className={projectStyles.page}>
      <header className={projectStyles.header}>
        <div>
          <h1>예산 대비 실적</h1>
          <p>
            {props.projectName} · 확정한 청구 실적을 승인 예산과 같은 기간·범위로 비교한다. 예측이나
            사용량 비율 배분은 하지 않는다.
          </p>
        </div>
        <Link href={`/projects/${props.projectId}`}>프로젝트로 돌아가기</Link>
      </header>
      {props.error ? <p role="alert">{props.error}</p> : null}
      {props.notice ? <p role="status">{props.notice}</p> : null}
      {props.canRead === false ? (
        <p>실적 조회 권한을 확인한 뒤 자료를 비교한다. 모델·가격 변경은 별도 탭에서 검토한다.</p>
      ) : props.baselines.length === 0 ? (
        <section className={projectStyles.panel}>
          <h2>승인 예산 없음</h2>
          <p>
            승인 예산이 없다. 먼저 예산을 승인한 뒤 실적과 비교한다.{' '}
            <Link href={`/projects/${props.projectId}/budget`}>승인 예산 화면</Link>
          </p>
        </section>
      ) : (
        <>
          <section className={projectStyles.panel} aria-label="비교 조건">
            <div className={styles.controls}>
              <label>
                승인 예산
                <select
                  value={props.selection.baselineId ?? ''}
                  onChange={(event) =>
                    select({ baselineId: event.target.value, periodMappingId: null })
                  }
                >
                  {props.baselines.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                기간 날짜
                <select
                  value={props.selection.periodMappingId ?? ''}
                  disabled={props.periodMappings.length === 0}
                  onChange={(event) => select({ periodMappingId: event.target.value })}
                >
                  {props.periodMappings.length === 0 ? (
                    <option value="">지정한 날짜 없음</option>
                  ) : null}
                  {props.periodMappings.map((item) => (
                    <option key={item.id} value={item.id}>
                      {`${rangeText(item.periods[0]!.start, item.periods.at(-1)!.end)} · ${formatLocalDateTime(item.createdAt)} 지정`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                비용 종류
                <select
                  value={props.selection.costKind}
                  onChange={(event) => select({ costKind: event.target.value as ActualCostKind })}
                >
                  {ACTUAL_COST_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {ACTUAL_COST_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
              </label>
              {props.canCreatePeriods && props.periodMappings.length > 0 ? (
                <button type="button" onClick={() => setCreating((value) => !value)}>
                  {creating ? '새 기간 날짜 닫기' : '새 기간 날짜 지정'}
                </button>
              ) : null}
            </div>
          </section>
          {baseline !== null && (props.periodMappings.length === 0 || creating) ? (
            <PeriodForm
              key={`${baseline.id}:${props.periodMappings[0]?.id ?? 'none'}`}
              baseline={baseline}
              expectedMappingId={props.periodMappings[0]?.id ?? null}
              canCreate={props.canCreatePeriods}
              onCreate={async (input) => {
                await props.onCreatePeriods(input)
                setCreating(false)
              }}
            />
          ) : null}
          {props.loading ? <p role="status">실적을 불러오는 중이다.</p> : null}
          {props.summary !== null ? (
            <Summary
              key={`${props.projectId}:${props.summary.dataFingerprint}`}
              summary={props.summary}
              {...(props.onExport === undefined ? {} : { onExport: props.onExport })}
              {...(props.onRetry === undefined ? {} : { onRetry: props.onRetry })}
              canManageBilling={props.canManageBilling ?? false}
            />
          ) : null}
        </>
      )}
    </div>
  )
}

function Summary({
  summary,
  onExport,
  onRetry,
  canManageBilling,
}: {
  readonly summary: ActualsSummaryDto
  readonly canManageBilling: boolean
} & Pick<BudgetActualsScreenProps, 'onExport' | 'onRetry'>) {
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string>()
  const active = useRef(false)
  const pending = useRef(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const exportResult = async (format: 'csv' | 'json') => {
    if (onExport === undefined || pending.current) return
    pending.current = true
    setExporting(true)
    setExportError(undefined)
    try {
      const file = await onExport(format, summary)
      if (active.current) downloadFile(file)
    } catch (cause) {
      if (active.current) setExportError(platformScreenError(cause).message)
    } finally {
      pending.current = false
      if (active.current) setExporting(false)
    }
  }
  const currency = summary.budgetCurrency
  const notComparable = '비교할 수 없음'
  const rate = actualRateText(summary)
  const total = summary.total
  const actualUnavailable = summary.periods.some((period) => period.actuals.length > 0)
    ? '환산 확인 필요'
    : '자료 없음'
  return (
    <>
      <section className={projectStyles.panel} aria-label="실적 요약">
        <h2>실적 요약</h2>
        <div className={styles.summary}>
          <p className={styles.metric}>
            <span>예산</span>
            <strong>{money(total.budget, currency)}</strong>
          </p>
          <p className={styles.metric}>
            <span>실적(예산 통화)</span>
            <strong>{money(total.converted, currency) ?? actualUnavailable}</strong>
          </p>
          <p className={styles.metric}>
            <span>차이(실적 - 예산)</span>
            <strong>{money(total.difference, currency) ?? notComparable}</strong>
          </p>
          <p className={styles.metric}>
            <span>증감률</span>
            <strong>
              {total.changeRate !== null
                ? formatPercent(total.changeRate)
                : total.difference !== null
                  ? '적용 불가(예산 0)'
                  : notComparable}
            </strong>
          </p>
          <p className={styles.metric}>
            <span>미배분</span>
            <strong>
              {summary.unallocated.length === 0 ? '미배분 없음' : moneyList(summary.unallocated)}
            </strong>
          </p>
        </div>
        <p className={styles.basis}>
          {`${ACTUAL_COMPLETENESS_LABELS[summary.completeness]} · ${ACTUAL_COST_KIND_LABELS[summary.costKind]} · ${actualScopeText(summary)}`}
        </p>
        <p className={styles.basis}>
          {`예산 기준: ${ACTUAL_BUDGET_AMOUNT_LABELS[summary.conversionPolicy.budgetAmounts]}(${currency})`}
          {rate === '' ? '' : ` · 고정 환율 ${rate}`}
          {` · 기준일 ${summary.asOf}(UTC) · 원통화 ${summary.originalCurrencies.join(', ') || '없음'}`}
        </p>
        {total.difference === null && total.reasons.length > 0 ? (
          <p className={styles.basis}>
            {`비교할 수 없는 이유: ${total.reasons.map((reason) => ACTUAL_REASON_LABELS[reason]).join(', ')}`}
          </p>
        ) : null}
        <p className={styles.basis}>
          {summary.importIds.length === 0
            ? '비교에 사용한 확정 배치가 없다.'
            : `비교에 사용한 확정 배치: ${summary.importIds.join(', ')}`}
        </p>
        <p className={styles.basis}>
          실적 차이는 원인 확인이 필요하다. 단가·사용량·비용 범위의 근거를 함께 검토한다.
        </p>
        {summary.total.reasons.includes('NO_MAPPING') || summary.unallocated.length > 0 ? (
          <p className={styles.basis}>
            {canManageBilling ? (
              <Link href="/settings/organization">실적 원문·프로젝트 매핑 확인</Link>
            ) : (
              '미배분·프로젝트 매핑은 실적 자료 관리자에게 확인을 요청한다.'
            )}
          </p>
        ) : null}
        <div className={styles.downloads}>
          <button
            type="button"
            disabled={exporting || onExport === undefined}
            onClick={() => void exportResult('csv')}
          >
            CSV 내려받기
          </button>
          <button
            type="button"
            disabled={exporting || onExport === undefined}
            onClick={() => void exportResult('json')}
          >
            JSON 내려받기
          </button>
          {exportError === undefined ? null : (
            <div role="alert">
              <p>{exportError}</p>
              {onRetry === undefined ? null : (
                <button type="button" onClick={onRetry}>
                  새 실적 확인
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <PlatformTable label="기간별 예산 대비 실적">
        <thead>
          <tr>
            <th scope="col">기간</th>
            <th scope="col">날짜</th>
            <th scope="col">상태</th>
            <th scope="col">예산</th>
            <th scope="col">원통화 실적</th>
            <th scope="col">실적(예산 통화)</th>
            <th scope="col">차이</th>
            <th scope="col">증감률</th>
            <th scope="col">예산 대비</th>
            <th scope="col">사유</th>
          </tr>
        </thead>
        <tbody>
          {summary.periods.map((period) => (
            <tr key={period.periodId}>
              <th scope="row">{period.label}</th>
              <td>{rangeText(period.start, period.end)}</td>
              <td>{ACTUAL_STATUS_LABELS[period.status]}</td>
              <td>{money(period.budget, currency)}</td>
              <td>{period.actuals.length === 0 ? '-' : moneyList(period.actuals)}</td>
              <td>{money(period.converted, currency) ?? '-'}</td>
              <td>{money(period.difference, currency) ?? '-'}</td>
              <td>{period.changeRate === null ? '-' : formatPercent(period.changeRate)}</td>
              <td>
                <Bar period={period} />
              </td>
              <td>{reasonText(period) || '-'}</td>
            </tr>
          ))}
        </tbody>
      </PlatformTable>
    </>
  )
}

function PeriodForm({
  baseline,
  expectedMappingId,
  canCreate,
  onCreate,
}: {
  readonly baseline: ActualsBaselineOption
  readonly expectedMappingId: string | null
  readonly canCreate: boolean
  readonly onCreate: (input: ActualPeriodsInput) => Promise<void>
}) {
  const id = useId()
  const [dates, setDates] = useState<Record<string, { start: string; end: string }>>({})
  const [components, setComponents] = useState<ActualComponent[]>(['charge', 'credit'])
  const [coverage, setCoverage] = useState<'full' | 'partial'>('full')
  const [amounts, setAmounts] = useState<'calculation' | 'display'>('calculation')
  const [rate, setRate] = useState('')
  const [asOf, setAsOf] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const budgetCurrency =
    amounts === 'display' ? baseline.displayCurrency : baseline.calculationCurrency
  const needsRate = budgetCurrency !== ACTUAL_CURRENCY

  const guide = (
    <p>
      1년차·2년차 같은 예산 기간은 실제 날짜가 아니다. 기간마다 실적과 비교할 시작일과 종료일을
      지정한다. 종료일은 포함하지 않는다.
    </p>
  )
  if (!canCreate)
    return (
      <section className={projectStyles.panel}>
        <h2>예산 기간 날짜</h2>
        {guide}
        <p>기간 날짜는 예산 승인자 또는 관리자가 지정해야 한다.</p>
      </section>
    )

  const setDate = (periodId: string, field: 'start' | 'end', value: string) =>
    setDates((current) => ({
      ...current,
      [periodId]: { start: '', end: '', ...current[periodId], [field]: value },
    }))

  const submit = async () => {
    const periods = baseline.periods.map(({ periodId }) => ({
      periodId,
      start: dates[periodId]?.start.trim() ?? '',
      end: dates[periodId]?.end.trim() ?? '',
    }))
    if (periods.some(({ start, end }) => !DATE.test(start) || !DATE.test(end)))
      return setFailure('모든 예산 기간에 시작일과 종료일을 입력한다(YYYY-MM-DD).')
    if (components.length === 0) return setFailure('비용 구성 요소를 1개 이상 선택한다.')
    const rateText = rate.trim().replace(/,/g, '')
    if (needsRate && rateText !== '' && (!RATE.test(rateText) || !DATE.test(asOf.trim())))
      return setFailure('환율은 양수로, 기준일은 YYYY-MM-DD로 함께 입력한다.')
    setPending(true)
    setFailure(null)
    try {
      await onCreate({
        baselineId: baseline.id,
        expectedMappingId,
        periods,
        costScope: { components, coverage },
        conversionPolicy: {
          budgetAmounts: amounts,
          rate:
            needsRate && rateText !== ''
              ? { from: ACTUAL_CURRENCY, to: budgetCurrency, rate: rateText, asOf: asOf.trim() }
              : null,
        },
      })
    } catch (cause) {
      setFailure(platformScreenError(cause).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <section className={projectStyles.panel}>
      <h2>예산 기간 날짜</h2>
      {guide}
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <PlatformTable label="예산 기간별 날짜">
          <thead>
            <tr>
              <th scope="col">예산 기간</th>
              <th scope="col">시작일</th>
              <th scope="col">종료일(제외)</th>
            </tr>
          </thead>
          <tbody className={styles.periodTable}>
            {baseline.periods.map((period) => (
              <tr key={period.periodId}>
                <th scope="row">{period.label}</th>
                <td>
                  <input
                    aria-label={`${period.label} 시작일`}
                    placeholder="YYYY-MM-DD"
                    value={dates[period.periodId]?.start ?? ''}
                    onChange={(event) => setDate(period.periodId, 'start', event.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label={`${period.label} 종료일(제외)`}
                    placeholder="YYYY-MM-DD"
                    value={dates[period.periodId]?.end ?? ''}
                    onChange={(event) => setDate(period.periodId, 'end', event.target.value)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </PlatformTable>
        <fieldset className={styles.fieldset}>
          <legend>비용 구성 요소</legend>
          {ACTUAL_COMPONENTS.map((component) => (
            <label key={component}>
              <input
                type="checkbox"
                checked={components.includes(component)}
                onChange={(event) =>
                  setComponents((current) =>
                    event.target.checked
                      ? [...current, component]
                      : current.filter((item) => item !== component),
                  )
                }
              />{' '}
              {ACTUAL_COMPONENT_LABELS[component]}
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.fieldset}>
          <legend>예산과 실적의 비용 범위</legend>
          {(['full', 'partial'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={`${id}-coverage`}
                checked={coverage === value}
                onChange={() => setCoverage(value)}
              />{' '}
              {ACTUAL_COVERAGE_LABELS[value]}
            </label>
          ))}
        </fieldset>
        <div className={styles.row}>
          <label className={styles.field}>
            비교할 예산 금액
            <select
              value={amounts}
              onChange={(event) => setAmounts(event.target.value as 'calculation' | 'display')}
            >
              <option value="calculation">
                {`${ACTUAL_BUDGET_AMOUNT_LABELS.calculation}(${baseline.calculationCurrency})`}
              </option>
              {baseline.displayCurrency !== baseline.calculationCurrency ? (
                <option value="display">
                  {`${ACTUAL_BUDGET_AMOUNT_LABELS.display}(${baseline.displayCurrency})`}
                </option>
              ) : null}
            </select>
          </label>
          {needsRate ? (
            <>
              <label className={styles.field}>
                {`1 ${ACTUAL_CURRENCY}당 ${budgetCurrency}`}
                <input
                  inputMode="decimal"
                  value={rate}
                  onChange={(event) => setRate(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                환율 기준일
                <input
                  placeholder="YYYY-MM-DD"
                  value={asOf}
                  onChange={(event) => setAsOf(event.target.value)}
                />
              </label>
            </>
          ) : null}
        </div>
        {needsRate ? (
          <p>
            환율을 비워 두면 {ACTUAL_CURRENCY} 실적을 {budgetCurrency} 예산으로 환산하지 않고,
            원통화 금액만 표시한다.
          </p>
        ) : null}
        {failure === null ? null : <p role="alert">{failure}</p>}
        <div>
          <button type="submit" disabled={pending}>
            기간 날짜 저장
          </button>
        </div>
      </form>
    </section>
  )
}
