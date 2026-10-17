import { useId, type ReactNode } from 'react'
import type { CostValueDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { assumptionRangeOf, widestAssumptionOf } from '@/presentation/view-models/assumption-range'
import {
  changeRateText,
  costStatusLabel,
  directionText,
  formatDelta,
  formatMoney,
  savingsText,
} from '@/presentation/view-models/format'
import type { KpiEvidenceTarget } from '@/presentation/view-models/summary-evidence'
import { CostValueCell } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './kpi-strip.module.css'

interface KpiStripProps {
  readonly summary: DecisionSummaryDto
  /** 누적 표기가 없는 기간 범위다. 예를 들어 '1년차~3년차'다. */
  readonly rangeLabel: string
  /** 기준안의 표시 이름이다. 예를 들어 'Closed API 전면 사용'이다. */
  readonly baselineName: string
  /** 검토 보기에서만 지정한다. 지정하면 지표마다 근거 보기 버튼을 둔다. */
  readonly onShowEvidence?: ((target: KpiEvidenceTarget) => void) | undefined
  /** 지정하면 예산 지표에 예산 입력 버튼을 둔다. */
  readonly onEditBudget?: (() => void) | undefined
  /** 조합 금액의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. 요약 화면은 추천 조합 기준이면 '추천 조합'을 지정한다. */
  readonly subject?: string
}

/**
 * 요약 화면 맨 위의 핵심 지표 5개다. 필요 예산, 기준안 대비 차이, 직원 1인당 월 비용, 요청 1건당 비용,
 * 예산 대비 차이를 같은 높이의 칸으로 보여준다. 미산정 지표는 0이 아니라 미산정으로 표시한다.
 */
export function KpiStrip({
  summary,
  rangeLabel,
  baselineName,
  onShowEvidence,
  onEditBudget,
  subject,
}: KpiStripProps) {
  const copy = COPY.kpi
  const evidence = (target: KpiEvidenceTarget, label: string, text?: string) =>
    onShowEvidence === undefined ? null : (
      <EvidenceButton
        key={target}
        label={label}
        text={text}
        onClick={() => onShowEvidence(target)}
      />
    )
  const { savings, kpis } = summary
  const variance = kpis.budgetVariance
  return (
    <section
      aria-label={copy.label}
      className={styles.strip}
      data-layout-row
      data-testid="decision-kpis"
    >
      <KpiTile
        label={copy.requiredBudget}
        {...(subject === undefined ? {} : { tag: copy.basisTag(subject) })}
        emphasis
        value={<CostValueCell cost={summary.budget.cumulative} compact />}
        note={requiredBudgetNote(rangeLabel, summary)}
        extra={<BudgetRange summary={summary} />}
        actions={[evidence('selected', COPY.totalsEvidence.selectedButton(subject))]}
      />
      <KpiTile
        label={copy.savings(baselineName)}
        value={<SavingsValue cost={savings.difference} />}
        tone={toneOf(savings.difference)}
        quiet
        note={`${changeRateText(savings.changeRate)} · ${copy.baselineAmount(
          costText(savings.baselineCumulative),
        )}`}
        actions={[
          evidence('difference', COPY.totalsEvidence.differenceButton, copy.differenceEvidence),
          evidence('baseline', COPY.totalsEvidence.baselineButton, copy.baselineEvidence),
        ]}
      />
      <KpiTile
        label={copy.perUser}
        value={<CostValueCell cost={kpis.costPerUserPerMonth.cost} compact />}
        note={copy.perUserNote(rangeLabel)}
        actions={[evidence('perUser', copy.perUserButton)]}
      />
      <KpiTile
        label={copy.perRequest}
        value={<CostValueCell cost={kpis.costPerRequest.cost} compact />}
        note={copy.perRequestNote(rangeLabel)}
        actions={[evidence('perRequest', copy.perRequestButton)]}
      />
      {variance === undefined ? (
        <KpiTile
          label={copy.budget}
          missing
          value={<span className={styles.missing}>{copy.budgetMissing}</span>}
          note={copy.budgetMissingNote}
          actions={[
            onEditBudget === undefined ? null : (
              <button key="edit" type="button" className={styles.action} onClick={onEditBudget}>
                {copy.enterBudget}
              </button>
            ),
          ]}
        />
      ) : (
        <KpiTile
          label={copy.budget}
          value={<DeltaValue cost={variance.variance} />}
          tone={toneOf(variance.variance)}
          note={budgetNote(variance.budget, variance.varianceRate)}
          actions={[
            evidence('budget', copy.budgetButton),
            onEditBudget === undefined ? null : (
              <button key="edit" type="button" className={styles.action} onClick={onEditBudget}>
                {copy.editBudget}
              </button>
            ),
          ]}
        />
      )}
    </section>
  )
}

export type Tone = 'lower' | 'higher' | 'neutral'

export interface KpiTileProps {
  readonly label: string
  readonly value: ReactNode
  readonly note: string
  readonly actions: readonly ReactNode[]
  readonly tone?: Tone
  /** 화면에서 가장 먼저 읽을 지표다(예: 필요 예산). 같은 띠의 다른 지표보다 크게 표시한다. */
  readonly emphasis?: boolean
  /** 값을 산정하지 못한 지표다(예: 예산 미입력). 문구에 더해 빗금으로 표시한다. */
  readonly missing?: boolean
  /** 설명 아래에 두는 보조 표시다(예: 필요 예산의 가정 범위 막대). */
  readonly extra?: ReactNode
  /** 이름표 아래에 표시하는 계산 기준이다. 예를 들어 '추천 조합 기준 · 미확정'이다. */
  readonly tag?: string
  /**
   * 실적과 연결하지 않은 예상 차이처럼 성과로 읽히면 안 되는 값이다. 방향(tone)은 기록하지만 금액을 색으로 강조하지
   * 않는다.
   */
  readonly quiet?: boolean
}

export function KpiTile({
  label,
  value,
  note,
  actions,
  tone = 'neutral',
  emphasis = false,
  missing = false,
  extra,
  tag,
  quiet = false,
}: KpiTileProps) {
  const labelId = useId()
  const visibleActions = actions.filter((action) => action !== null)
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={styles.tile}
      data-tone={tone}
      data-emphasis={emphasis || undefined}
      data-missing={missing || undefined}
      data-quiet={quiet || undefined}
    >
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      {tag === undefined ? null : <p className={styles.tag}>{tag}</p>}
      <div className={styles.value}>{value}</div>
      <p className={styles.note}>{note}</p>
      {extra}
      {visibleActions.length === 0 ? null : <div className={styles.actions}>{visibleActions}</div>}
    </div>
  )
}

/** 차이 금액이다. 증가는 + 부호를 붙이고, 미산정은 사유와 함께 상태를 표시한다. */
export function DeltaValue({ cost }: { readonly cost: CostValueDto }) {
  return cost.status === 'calculated' ? (
    <span className={styles.amount}>{formatDelta(cost.value)}</span>
  ) : (
    <CostValueCell cost={cost} compact />
  )
}

/** 기준안 대비 차이 금액이다. 부호 대신 '절감', '증가' 문구와 색으로 방향을 구분한다. */
function SavingsValue({ cost }: { readonly cost: CostValueDto }) {
  if (cost.status !== 'calculated') {
    return <CostValueCell cost={cost} compact />
  }
  return <span className={styles.amount}>{savingsText(cost.value)}</span>
}

export function toneOf(cost: CostValueDto): Tone {
  if (cost.status !== 'calculated' || Number(cost.value.amount) === 0) {
    return 'neutral'
  }
  return cost.value.amount.startsWith('-') ? 'lower' : 'higher'
}

function budgetNote(budget: MoneyDto, rate: RatioDto): string {
  const amount = formatMoney(budget)
  if (rate.status !== 'calculated') {
    // 차이율을 산정하지 못하면 사유를 '보다'로 이으면 문장이 성립하지 않으므로, 예산과 사유를 나란히 표시한다.
    return COPY.kpi.budgetUnknown(amount, directionText(rate))
  }
  if (Number(rate.value) === 0) {
    return COPY.kpi.budgetSame(amount)
  }
  return COPY.kpi.budgetNote(amount, directionText(rate))
}

/** 필요 예산 설명이다. 가정 범위를 계산할 수 있으면 누적 전망 뒤에 범위를 함께 표시한다. */
/**
 * 필요 예산의 가정 범위 막대다. 범위의 낮은 값과 높은 값 사이에서 필요 예산의 위치를 표시하고, 범위를 가장 크게 바꾸는
 * 가정을 적는다. 낮은 값과 높은 값은 카드 설명에 문장으로 있으므로, 막대는 보조 기술에 숨긴다.
 */
function BudgetRange({ summary }: { readonly summary: DecisionSummaryDto }) {
  const range = assumptionRangeOf(summary.assumptions)
  const point = summary.budget.cumulative
  if (range === undefined || point.status !== 'calculated') return null
  const low = Number(range.low.amount),
    high = Number(range.high.amount)
  const share = high > low ? (Number(point.value.amount) - low) / (high - low) : 0
  const position = `${Math.round(Math.min(Math.max(share, 0), 1) * 1000) / 10}%`
  const driver = widestAssumptionOf(summary.assumptions)
  return (
    <div className={styles.range}>
      <div className={styles.rangeBar} data-testid="budget-range" aria-hidden="true">
        <span className={styles.rangeMarker} style={{ left: position }} />
      </div>
      <div className={styles.rangeEnds} aria-hidden="true">
        <span>{formatMoney(range.low)}</span>
        <span>{formatMoney(range.high)}</span>
      </div>
      {driver === undefined ? null : (
        <p className={styles.rangeDriver}>{COPY.kpi.rangeDriver(driver)}</p>
      )}
    </div>
  )
}

function requiredBudgetNote(rangeLabel: string, summary: DecisionSummaryDto): string {
  const note = COPY.kpi.requiredBudgetNote(rangeLabel)
  const range = assumptionRangeOf(summary.assumptions)
  return range === undefined
    ? note
    : `${note} · ${COPY.kpi.assumptionRange(formatMoney(range.low), formatMoney(range.high))}`
}

function costText(cost: CostValueDto): string {
  return cost.status === 'calculated' ? formatMoney(cost.value) : costStatusLabel(cost.status)
}
