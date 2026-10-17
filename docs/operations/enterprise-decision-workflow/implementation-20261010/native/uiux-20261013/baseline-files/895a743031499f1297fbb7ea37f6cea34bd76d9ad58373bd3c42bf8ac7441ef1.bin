'use client'

import { useState, type KeyboardEvent } from 'react'
import type { CostValueDto, PeriodDto } from '@/application/dtos/common'
import type { MixViewDto } from '@/application/dtos/mix-view'
import { COPY } from '@/presentation/copy'
import { formatMoney, periodSpanLabel } from '@/presentation/view-models/format'
import {
  periodCostChartModel,
  type ChartBar,
  type PeriodBudget,
  type PeriodChartModel,
} from '@/presentation/view-models/period-cost-chart'
import { CostValueCell, MoneyAmount } from './cost-value-cell'
import { EvidenceButton } from './evidence-button'
import styles from './period-cost-chart.module.css'
import { keyboardScrollProps, useKeyboardScroll } from './scroll-region'
import { useElementWidth } from './use-element-width'

/** 크기를 잴 수 없는 환경(서버 렌더링, 테스트)의 차트 너비다. */
const DEFAULT_WIDTH = 720
const SERIES_COLORS = 5

interface PeriodCostChartProps {
  readonly view: MixViewDto
  readonly periods: readonly PeriodDto[]
  readonly optionName: (optionId: string) => string
  /** 기간별 예산이다. 지정하면 막대에 예산 위치를 표시한다. */
  readonly budgets?: readonly PeriodBudget[]
  /** 지정하면 막대와 표의 행마다 근거 보기를 연다. */
  readonly onShowEvidence?: (periodId: string) => void
  /** 지정하면 이 너비로 그린다. 지정하지 않으면 차트 영역의 너비를 잰다. */
  readonly width?: number
  /** 조합 금액의 주어다. 지정하지 않으면 '선택 조합'을 사용한다. 요약 화면은 추천 조합 기준이면 '추천 조합'을 지정한다. */
  readonly subject?: string
}

/**
 * 기간별 선택 조합 비용 차트다. 막대는 선택한 배포 방식별 비용을 쌓은 값이고, 막대 위에 선택 조합 합계와
 * 기준안 합계를 표시한다. 미산정 대안은 막대에 그리지 않고 합계를 미산정으로 표시한다. 같은 값을 표로도 볼 수 있다.
 */
export function PeriodCostChart({
  view,
  periods,
  optionName,
  budgets = [],
  onShowEvidence,
  width,
  subject,
}: PeriodCostChartProps) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  const [boxRef, measured] = useElementWidth()
  const model = periodCostChartModel(view, periods, budgets, width ?? measured ?? DEFAULT_WIDTH)
  const copy = COPY.periodChart
  const title = copy.title(subject)
  const keyboardScroll = useKeyboardScroll(boxRef)
  const color = (optionId: string) =>
    `var(--series-${(Math.max(model.optionIds.indexOf(optionId), 0) % SERIES_COLORS) + 1})`
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        <h3 className={styles.title}>{title}</h3>
        <span role="group" aria-label={COPY.chart.viewToggle} className={styles.toggle}>
          {(['chart', 'table'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              className={styles.toggleButton}
              onClick={() => setMode(item)}
            >
              {item === 'chart' ? COPY.chart.chartView : COPY.chart.tableView}
            </button>
          ))}
        </span>
      </figcaption>
      <ul aria-label={COPY.chart.legend} className={styles.legend}>
        {model.optionIds.map((optionId) => (
          <li key={optionId}>
            <span
              className={styles.swatch}
              style={{ background: color(optionId) }}
              aria-hidden="true"
            />
            {optionName(optionId)}
          </li>
        ))}
        {budgets.length === 0 ? null : (
          <li>
            <span className={styles.budgetSwatch} aria-hidden="true" />
            {copy.budget}
          </li>
        )}
      </ul>
      <div
        ref={boxRef}
        className={styles.box}
        {...keyboardScrollProps(keyboardScroll, COPY.scrollRegion[mode](title))}
      >
        {mode === 'chart' ? (
          <ChartView
            model={model}
            range={periodSpanLabel(periods)}
            color={color}
            optionName={optionName}
            onShowEvidence={onShowEvidence}
            subject={subject}
          />
        ) : (
          <TableView
            model={model}
            view={view}
            hasBudget={budgets.length > 0}
            optionName={optionName}
            onShowEvidence={onShowEvidence}
            subject={subject}
          />
        )}
      </div>
    </figure>
  )
}

interface ChartViewProps {
  readonly model: PeriodChartModel
  readonly range: string
  readonly color: (optionId: string) => string
  readonly optionName: (optionId: string) => string
  readonly onShowEvidence: ((periodId: string) => void) | undefined
  readonly subject: string | undefined
}

function ChartView({ model, range, color, optionName, onShowEvidence, subject }: ChartViewProps) {
  const { plot } = model
  return (
    <svg
      role="group"
      aria-label={COPY.periodChart.description(range, subject)}
      viewBox={`0 0 ${model.width} ${model.height}`}
      width={model.width}
      height={model.height}
      className={styles.svg}
    >
      <g data-axis="y">
        {model.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={plot.left}
              x2={plot.right}
              y1={tick.position}
              y2={tick.position}
              className={styles.grid}
            />
            <text x={plot.left - 8} y={tick.position + 4} textAnchor="end">
              {tick.label}
            </text>
          </g>
        ))}
      </g>
      {model.bars.map((bar) => (
        <Bar
          key={bar.periodId}
          bar={bar}
          plotBottom={plot.bottom}
          color={color}
          optionName={optionName}
          onShowEvidence={onShowEvidence}
          subject={subject}
        />
      ))}
    </svg>
  )
}

interface BarProps {
  readonly bar: ChartBar
  readonly plotBottom: number
  readonly color: (optionId: string) => string
  readonly optionName: (optionId: string) => string
  readonly onShowEvidence: ((periodId: string) => void) | undefined
  readonly subject: string | undefined
}

function Bar({ bar, plotBottom, color, optionName, onShowEvidence, subject }: BarProps) {
  const copy = COPY.periodChart
  const open = () => onShowEvidence?.(bar.periodId)
  const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      open()
    }
  }
  const interactive =
    onShowEvidence === undefined
      ? {}
      : {
          role: 'button',
          tabIndex: 0,
          'aria-label': copy.evidenceButton(bar.label, subject),
          onClick: open,
          onKeyDown,
          className: styles.barButton,
        }
  return (
    <g data-period={bar.periodId} {...interactive}>
      {bar.segments.map((segment) => (
        <rect
          key={segment.optionId}
          data-segment={segment.optionId}
          x={bar.x}
          y={segment.y}
          width={bar.width}
          height={Math.max(segment.height, 0)}
          fill={color(segment.optionId)}
        >
          <title>
            {copy.segment(bar.label, optionName(segment.optionId), formatMoney(segment.money))}
          </title>
        </rect>
      ))}
      {bar.budget === undefined ? null : (
        <line
          data-budget-marker
          x1={bar.x - 10}
          x2={bar.x + bar.width + 10}
          y1={bar.budget.y}
          y2={bar.budget.y}
          className={styles.budgetLine}
        >
          <title>{copy.budgetMarker(bar.label, formatMoney(bar.budget.money))}</title>
        </line>
      )}
      <text
        x={bar.center}
        y={bar.labelTop - 24}
        textAnchor="middle"
        className={styles.totalLabel}
        data-incomplete={bar.total.status !== 'calculated'}
      >
        {bar.total.status === 'calculated' ? formatMoney(bar.total.value) : copy.incomplete}
      </text>
      <text x={bar.center} y={bar.labelTop - 8} textAnchor="middle" className={styles.subLabel}>
        {baselineText(bar.baseline)}
      </text>
      <text x={bar.center} y={plotBottom + 20} textAnchor="middle" className={styles.axisLabel}>
        {bar.label}
      </text>
    </g>
  )
}

function baselineText(baseline: CostValueDto): string {
  return baseline.status === 'calculated'
    ? COPY.periodChart.baseline(formatMoney(baseline.value))
    : COPY.periodChart.baselineUnknown
}

interface TableViewProps {
  readonly model: PeriodChartModel
  readonly view: MixViewDto
  readonly hasBudget: boolean
  readonly optionName: (optionId: string) => string
  readonly onShowEvidence: ((periodId: string) => void) | undefined
  readonly subject: string | undefined
}

function TableView({
  model,
  view,
  hasBudget,
  optionName,
  onShowEvidence,
  subject,
}: TableViewProps) {
  const copy = COPY.periodChart
  return (
    <table className={styles.table}>
      <caption className={styles.srOnly}>{copy.tableCaption(subject)}</caption>
      <thead>
        <tr>
          <th scope="col">{copy.periodColumn}</th>
          {model.optionIds.map((optionId) => (
            <th key={optionId} scope="col">
              {optionName(optionId)}
            </th>
          ))}
          <th scope="col">{copy.totalColumn(subject)}</th>
          <th scope="col">{copy.baselineColumn}</th>
          {hasBudget ? <th scope="col">{copy.budgetColumn}</th> : null}
          {onShowEvidence === undefined ? null : <th scope="col">{copy.evidenceColumn}</th>}
        </tr>
      </thead>
      <tbody>
        {model.bars.map((bar) => {
          const period = view.selected.periods.find((item) => item.periodId === bar.periodId)
          return (
            <tr key={bar.periodId}>
              <th scope="row">{bar.label}</th>
              {model.optionIds.map((optionId) => {
                const option = period?.options.find((item) => item.optionId === optionId)
                return (
                  <td key={optionId}>
                    {option === undefined ? (
                      copy.notSelected
                    ) : (
                      <CostValueCell cost={option.cost} compact />
                    )}
                  </td>
                )
              })}
              <td>
                <CostValueCell cost={bar.total} compact />
              </td>
              <td>
                <CostValueCell cost={bar.baseline} compact />
              </td>
              {hasBudget ? (
                <td>
                  {bar.budget === undefined ? null : <MoneyAmount money={bar.budget.money} />}
                </td>
              ) : null}
              {onShowEvidence === undefined ? null : (
                <td>
                  <EvidenceButton
                    label={copy.evidenceButton(bar.label, subject)}
                    onClick={() => onShowEvidence(bar.periodId)}
                  />
                </td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
