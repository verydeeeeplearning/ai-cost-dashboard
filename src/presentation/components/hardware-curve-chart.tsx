'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { COPY } from '@/presentation/copy'
import type { HardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'
import styles from './hardware-curve-chart.module.css'
import type { ChartLoader, MountedChart } from './hardware-curve-chart-runtime'

export type {
  ChartHandlers,
  ChartLoader,
  ChartRuntime,
  MountedChart,
} from './hardware-curve-chart-runtime'

/**
 * ECharts 연결을 불러온다. 비교 화면에 들어올 때만 내려받도록 동적으로 불러오므로, 다른 화면의 초기 JS에는 그래프
 * 라이브러리가 포함되지 않는다.
 */
export const loadEchartsRuntime: ChartLoader = () =>
  import('./hardware-curve-chart-echarts').then((module) => module.echartsRuntime)

interface HardwareCurveChartProps {
  readonly spec: HardwareChartSpec
  readonly loader?: ChartLoader
  readonly onPick: (interactivity: number) => void
  readonly onLegendToggle: (hardwareId: string, visible: boolean) => void
}

type LoadStatus = 'loading' | 'ready' | 'failed'

/**
 * 하드웨어별 처리량 곡선 그래프다. 확대·이동, 측정점 정보 상자, 그래프를 눌러 운영점 이동하기를 제공한다. 범례는
 * 키보드로 조작할 수 있도록 하드웨어별 HTML 버튼(aria-pressed)으로 제공하고, 화면 낭독기용 요약은 그래프의 설명
 * (aria-describedby)으로 연결한다. 그래프 라이브러리를 불러오지 못하면, 대체 문구를 표시하고, 범례, 요약, 화면의 다른
 * 영역은 그대로 사용할 수 있다.
 */
export function HardwareCurveChart({
  spec,
  loader = loadEchartsRuntime,
  onPick,
  onLegendToggle,
}: HardwareCurveChartProps) {
  const element = useRef<HTMLDivElement>(null)
  const chart = useRef<MountedChart | undefined>(undefined)
  const pick = useRef(onPick)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const summaryId = useId()
  const copy = COPY.hardwarePage

  useEffect(() => {
    pick.current = onPick
  }, [onPick])

  useEffect(() => {
    let cancelled = false
    loader().then(
      (runtime) => {
        if (cancelled || element.current === null) {
          return
        }
        chart.current = runtime.mount(element.current, {
          onPick: (value) => pick.current(value),
        })
        setStatus('ready')
      },
      () => {
        if (!cancelled) {
          setStatus('failed')
        }
      },
    )
    return () => {
      cancelled = true
      chart.current?.dispose()
      chart.current = undefined
    }
  }, [loader])

  useEffect(() => {
    if (status === 'ready') {
      chart.current?.render(spec)
      const observer = new MutationObserver(() => chart.current?.render(spec, true))
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      })
      return () => observer.disconnect()
    }
  }, [spec, status])

  useEffect(() => {
    const target = element.current
    if (status !== 'ready' || target === null || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => chart.current?.resize())
    observer.observe(target)
    return () => observer.disconnect()
  }, [status])

  return (
    <div className={styles.frame}>
      <div className={styles.toolbar}>
        <p className={styles.hint}>{copy.chartHint}</p>
        <button
          type="button"
          className={styles.reset}
          disabled={status !== 'ready'}
          onClick={() => chart.current?.resetZoom()}
        >
          {copy.resetZoom}
        </button>
      </div>
      {spec.series.length === 0 ? null : (
        <div role="group" aria-label={copy.legendGroup} className={styles.legend}>
          {spec.series.map((item) => (
            <button
              key={item.hardwareId}
              type="button"
              aria-pressed={!item.hidden}
              className={styles.legendItem}
              style={{ '--swatch': `var(${item.color})` } as React.CSSProperties}
              onClick={() => onLegendToggle(item.hardwareId, item.hidden)}
            >
              <span aria-hidden="true" className={styles.legendSwatch} data-line={item.lineStyle} />
              {item.name}
            </button>
          ))}
        </div>
      )}
      {status === 'failed' ? <p className={styles.fallback}>{copy.chartFailed}</p> : null}
      {status === 'loading' ? (
        <p role="status" className={styles.loading}>
          {copy.chartLoading}
        </p>
      ) : null}
      <div
        ref={element}
        className={styles.canvas}
        data-status={status}
        role="img"
        aria-label={copy.chartLabel}
        aria-describedby={summaryId}
        hidden={status === 'failed'}
      />
      <p id={summaryId} className={styles.srOnly}>
        {spec.summary}
      </p>
    </div>
  )
}
