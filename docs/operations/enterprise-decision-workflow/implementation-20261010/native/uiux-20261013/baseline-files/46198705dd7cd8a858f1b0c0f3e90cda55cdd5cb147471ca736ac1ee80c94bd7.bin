'use client'

import { useState, type ReactNode } from 'react'
import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import { COPY } from '@/presentation/copy'
import { chartModel, seriesColor } from '@/presentation/view-models/crossover-chart'
import { compactNumber, formatTokens } from '@/presentation/view-models/format'
import styles from './crossover-chart.module.css'
import { CostValueCell } from './cost-value-cell'
import { keyboardScrollProps, useKeyboardScroll } from './scroll-region'
import { useElementWidth } from './use-element-width'

/** 크기를 잴 수 없는 환경(서버 렌더링, 테스트)의 차트 너비다. */
const DEFAULT_WIDTH = 720

interface CrossoverChartProps {
  readonly view: CrossoverViewDto
  readonly optionName: (optionId: string) => string
  /** 지정하면 이 너비로 그린다. 지정하지 않으면 차트 영역의 너비를 잰다. */
  readonly width?: number
  /** 차트 제목 줄의 보기 전환 버튼 앞에 표시하는 상태 문구다. 문구가 바뀌어도 차트의 크기와 위치는 그대로다. */
  readonly status?: ReactNode
}

/**
 * 사용량별 월 비용 차트다. 가로축은 월 토큰 사용량, 세로축은 월 비용이며 둘 다 로그 척도다.
 * 미산정 구간은 선을 끊고, 같은 값을 표로도 볼 수 있다.
 */
export function CrossoverChart({ view, optionName, width, status }: CrossoverChartProps) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  const [boxRef, measured] = useElementWidth()
  const model = chartModel(view, width ?? measured ?? DEFAULT_WIDTH)
  const copy = COPY.chart
  const keyboardScroll = useKeyboardScroll(boxRef)
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        <span className={styles.title}>{copy.title}</span>
        {status === undefined ? null : <span className={styles.status}>{status}</span>}
        <span role="group" aria-label={copy.viewToggle} className={styles.toggle}>
          {(['chart', 'table'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              className={styles.toggleButton}
              onClick={() => setMode(item)}
            >
              {item === 'chart' ? copy.chartView : copy.tableView}
            </button>
          ))}
        </span>
      </figcaption>
      <ul aria-label={copy.legend} className={styles.legend}>
        {view.series.map((series) => (
          <li key={series.optionId}>
            <span
              className={styles.swatch}
              style={{ background: seriesColor(view.series, series.optionId) }}
              aria-hidden="true"
            />
            {optionName(series.optionId)}
          </li>
        ))}
      </ul>
      <div
        ref={boxRef}
        className={styles.box}
        {...keyboardScrollProps(keyboardScroll, COPY.scrollRegion[mode](copy.title))}
      >
        {mode === 'chart' ? (
          <svg
            role="img"
            aria-label={copy.description(formatTokens(view.monthlyTokens))}
            viewBox={`0 0 ${model.width} ${model.height}`}
            width={model.width}
            height={model.height}
            className={styles.svg}
          >
            <g data-axis="y">
              {model.yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={model.plot.left}
                    x2={model.plot.right}
                    y1={tick.position}
                    y2={tick.position}
                    className={styles.grid}
                  />
                  <text x={model.plot.left - 8} y={tick.position + 4} textAnchor="end">
                    {tick.label}
                  </text>
                </g>
              ))}
            </g>
            <g data-axis="x">
              {model.xTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={tick.position}
                    x2={tick.position}
                    y1={model.plot.top}
                    y2={model.plot.bottom}
                    className={styles.grid}
                  />
                  <text x={tick.position} y={model.plot.bottom + 18} textAnchor="middle">
                    {tick.label}
                  </text>
                </g>
              ))}
            </g>
            <text x={model.plot.left} y={14} className={styles.axisTitle}>
              {copy.yAxis}
            </text>
            <text
              x={model.plot.right}
              y={model.height - 4}
              textAnchor="end"
              className={styles.axisTitle}
            >
              {copy.xAxis}
            </text>
            {model.presets.map((preset) => (
              <g key={preset.periodId} data-preset={preset.periodId}>
                <line
                  x1={preset.x}
                  x2={preset.x}
                  y1={model.plot.top}
                  y2={model.plot.bottom}
                  className={styles.preset}
                />
                <text x={preset.x + 4} y={model.plot.top + 12} className={styles.presetLabel}>
                  {preset.label}
                </text>
              </g>
            ))}
            {model.series.map((series) => (
              <path
                key={series.optionId}
                data-series={series.optionId}
                d={series.path}
                className={styles.line}
                style={{ stroke: seriesColor(view.series, series.optionId) }}
              />
            ))}
            {model.crossovers.map((crossover) => (
              <g key={crossover.apiOptionId}>
                <rect
                  data-crossover={crossover.apiOptionId}
                  x={crossover.x - 5}
                  y={crossover.y - 5}
                  width={10}
                  height={10}
                  transform={`rotate(45 ${crossover.x} ${crossover.y})`}
                  className={styles.crossover}
                />
                <text
                  data-crossover-label={crossover.apiOptionId}
                  x={crossover.labelX}
                  y={crossover.labelY}
                  textAnchor={crossover.labelAnchor}
                  className={styles.crossoverLabel}
                >
                  {crossover.label}
                </text>
              </g>
            ))}
            <g data-testid="usage-marker" data-monthly-tokens={model.usage.monthlyTokens}>
              <line
                x1={model.usage.x}
                x2={model.usage.x}
                y1={model.plot.top}
                y2={model.plot.bottom}
                className={styles.usage}
              />
              {model.usage.points.map((point) => (
                <circle
                  key={point.optionId}
                  cx={model.usage.x}
                  cy={point.y}
                  r={5}
                  className={styles.dot}
                  style={{ fill: seriesColor(view.series, point.optionId) }}
                />
              ))}
              <text
                x={model.usage.labelAnchor === 'start' ? model.usage.x + 6 : model.usage.x - 6}
                y={model.plot.bottom - 6}
                textAnchor={model.usage.labelAnchor}
                className={styles.usageLabel}
              >
                {copy.usageMarker(compactNumber(model.usage.monthlyTokens))}
              </text>
            </g>
            {model.labels.map((label) => (
              <g key={label.optionId}>
                <circle
                  data-end-swatch={label.optionId}
                  cx={model.plot.right + 12}
                  cy={label.y}
                  r={4}
                  style={{ fill: seriesColor(view.series, label.optionId) }}
                />
                <text
                  data-end-label={label.optionId}
                  x={model.plot.right + 20}
                  y={label.y + 4}
                  className={styles.endLabel}
                >
                  {optionName(label.optionId)}
                </text>
              </g>
            ))}
          </svg>
        ) : (
          <ChartTable view={view} optionName={optionName} />
        )}
      </div>
    </figure>
  )
}

function ChartTable({ view, optionName }: Omit<CrossoverChartProps, 'width'>) {
  const copy = COPY.chart
  const tokens = view.series[0]?.points.map(({ monthlyTokens }) => monthlyTokens) ?? []
  return (
    <table className={styles.table}>
      <caption className={styles.tableCaption}>{copy.tableCaption}</caption>
      <thead>
        <tr>
          <th scope="col">{copy.tokensColumn}</th>
          {view.series.map((series) => (
            <th key={series.optionId} scope="col">
              {optionName(series.optionId)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {tokens.map((monthlyTokens, index) => (
          <tr key={monthlyTokens}>
            <th scope="row">{formatTokens(monthlyTokens)}</th>
            {view.series.map((series) => {
              const point = series.points[index]
              return (
                <td key={series.optionId}>
                  {point === undefined ? null : <CostValueCell cost={point.cost} compact />}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 요소의 너비를 잰다. ResizeObserver가 없으면 너비를 모르는 것으로 둔다. */
