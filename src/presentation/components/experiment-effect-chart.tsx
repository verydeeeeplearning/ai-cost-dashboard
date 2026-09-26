'use client'

import { useState } from 'react'
import type { CostValueDto } from '@/application/dtos/common'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { COPY } from '@/presentation/copy'
import {
  experimentEffectChartModel,
  type EffectChartModel,
  type EffectRow,
} from '@/presentation/view-models/experiment-effect-chart'
import { rateText, savingsOf, savingsText } from '@/presentation/view-models/experiment-text'
import { costStatusLabel, formatMoney } from '@/presentation/view-models/format'
import { CostValueCell } from './cost-value-cell'
import styles from './experiment-effect-chart.module.css'
import { useElementWidth } from './use-element-width'

/** 크기를 잴 수 없는 환경(서버 렌더링, 테스트)의 차트 너비다. */
const DEFAULT_WIDTH = 720

interface ExperimentEffectChartProps {
  readonly view: ExperimentsViewDto
  /** 누적 표기가 없는 기간 범위다. 예를 들어 '1년차~3년차'다. */
  readonly rangeLabel: string
  /** 지정하면 이 너비로 그린다. 지정하지 않으면 차트 영역의 너비를 잰다. */
  readonly width?: number
}

/**
 * 실험별 비용 절감액 차트다. 계산한 실험마다 절감액 막대를 그리고, 두 개 이상이면 실험별 절감액 합계(참고)와 모든 실험을
 * 함께 적용한 결합 결과를 나란히 그려 실험 간 중복 효과를 보여준다. 같은 값을 표로도 볼 수 있다.
 */
export function ExperimentEffectChart({ view, rangeLabel, width }: ExperimentEffectChartProps) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  const [boxRef, measured] = useElementWidth()
  const model = experimentEffectChartModel(view, width ?? measured ?? DEFAULT_WIDTH)
  const copy = COPY.experiments.chart
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        <span className={styles.title}>{copy.title}</span>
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
      <p className={styles.description}>{copy.description(rangeLabel)}</p>
      <div ref={boxRef} className={styles.box}>
        {model.rows.length === 0 ? (
          <p className={styles.empty}>{copy.empty}</p>
        ) : mode === 'chart' ? (
          <ChartView model={model} rangeLabel={rangeLabel} />
        ) : (
          <TableView view={view} />
        )}
      </div>
      <OverlapNote view={view} />
    </figure>
  )
}

function rowLabel(row: EffectRow): string {
  const copy = COPY.experiments
  if (row.key === 'sum') {
    return copy.chart.sumRow
  }
  return row.key === 'combined' ? copy.chart.combinedRow : (copy.names[row.key] ?? row.key)
}

/** 막대 옆 금액이다. 절감은 '절감', 증가는 '증가'를 붙인다. */
function valueText(difference: CostValueDto): string {
  const copy = COPY.experiments.chart
  if (difference.status !== 'calculated') {
    return costStatusLabel(difference.status)
  }
  const amount = Number(difference.value.amount)
  if (amount === 0) {
    return copy.same
  }
  return amount < 0
    ? copy.lower(formatMoney(savingsOf(difference.value)))
    : copy.higher(formatMoney(difference.value))
}

function ChartView({
  model,
  rangeLabel,
}: {
  readonly model: EffectChartModel
  readonly rangeLabel: string
}) {
  const { plot } = model
  return (
    <svg
      role="group"
      aria-label={COPY.experiments.chart.description(rangeLabel)}
      viewBox={`0 0 ${model.width} ${model.height}`}
      width={model.width}
      height={model.height}
      className={styles.svg}
    >
      <g data-axis="x">
        {model.ticks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={tick.position}
              x2={tick.position}
              y1={plot.top}
              y2={plot.bottom}
              className={tick.value === 0 ? styles.zero : styles.grid}
            />
            <text x={tick.position} y={plot.bottom + 18} textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}
      </g>
      {model.rows.map((row) => (
        <g
          key={row.key}
          data-row={row.key}
          data-tone={row.tone}
          data-reference={row.reference}
          className={styles.row}
        >
          <text x={plot.left - 12} y={row.y + 4} textAnchor="end" className={styles.rowLabel}>
            {rowLabel(row)}
          </text>
          {row.bar === undefined ? null : (
            <rect
              x={row.bar.x}
              y={row.y - 9}
              width={Math.max(row.bar.width, 1)}
              height={18}
              rx={3}
              className={styles.bar}
            >
              <title>{`${rowLabel(row)}: ${valueText(row.difference)}`}</title>
            </rect>
          )}
          <text x={plot.right + 12} y={row.y + 4} className={styles.value}>
            {valueText(row.difference)}
          </text>
        </g>
      ))}
    </svg>
  )
}

function TableView({ view }: { readonly view: ExperimentsViewDto }) {
  const copy = COPY.experiments
  const rows = view.experiments.flatMap(({ kind, outcome }) =>
    outcome === undefined ? [] : [{ key: kind, outcome }],
  )
  const { combined } = view
  return (
    <table className={styles.table}>
      <caption className={styles.srOnly}>{copy.chart.tableCaption}</caption>
      <thead>
        <tr>
          <th scope="col">{copy.chart.experimentColumn}</th>
          <th scope="col">{copy.chart.differenceColumn}</th>
          <th scope="col">{copy.chart.rateColumn}</th>
          <th scope="col">{copy.chart.appliedColumn}</th>
          <th scope="col">{copy.chart.skippedColumn}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, outcome }) => {
          const scope = outcome.scopes[0]
          return (
            <tr key={key}>
              <th scope="row">{copy.names[key] ?? key}</th>
              <td>
                <CostValueCell cost={outcome.difference} compact signed />
              </td>
              <td>{rateText(outcome.changeRate)}</td>
              <td>{copy.chart.count(String(scope?.applied.length ?? 0))}</td>
              <td>{copy.chart.count(String(scope?.skipped.length ?? 0))}</td>
            </tr>
          )
        })}
        {combined === undefined || rows.length < 2 ? null : (
          <>
            <tr data-reference="true">
              <th scope="row">{copy.chart.sumRow}</th>
              <td>
                <CostValueCell cost={combined.sumOfIndividual} compact signed />
              </td>
              <td colSpan={3}>{copy.chart.referenceRow}</td>
            </tr>
            <tr>
              <th scope="row">{copy.chart.combinedRow}</th>
              <td>
                <CostValueCell cost={combined.difference} compact signed />
              </td>
              <td>{rateText(combined.changeRate)}</td>
              <td colSpan={2} />
            </tr>
          </>
        )}
      </tbody>
    </table>
  )
}

/** 실험 간 중복 효과 문장이다. 실험이 두 개 이상일 때만 표시한다. */
function OverlapNote({ view }: { readonly view: ExperimentsViewDto }) {
  const copy = COPY.experiments.chart
  const { combined } = view
  if (combined === undefined || combined.kinds.length < 2) {
    return null
  }
  const { overlap } = combined
  if (overlap.status !== 'calculated') {
    return null
  }
  const amount = Number(overlap.value.amount)
  const text =
    amount === 0
      ? copy.overlapZero
      : amount > 0
        ? copy.overlapLower(formatMoney(overlap.value))
        : copy.overlapHigher(savingsText(overlap))
  return (
    <p className={styles.overlap} data-tone={amount > 0 ? 'overlap' : 'neutral'}>
      {text}
    </p>
  )
}
