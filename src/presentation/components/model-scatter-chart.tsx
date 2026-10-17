'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { COPY } from '@/presentation/copy'
import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'
import styles from './model-scatter-chart.module.css'
import type { MountedScatterChart, ScatterChartLoader } from './model-scatter-chart-runtime'

export type {
  MountedScatterChart,
  ScatterChartLoader,
  ScatterChartRuntime,
} from './model-scatter-chart-runtime'

/**
 * ECharts 연결을 불러온다. 모델 성능 화면에 들어올 때만 내려받도록 동적으로 불러오므로, 다른 화면의 초기 JS에는 그래프
 * 라이브러리가 포함되지 않는다.
 */
export const loadScatterRuntime: ScatterChartLoader = () =>
  import('./model-scatter-chart-echarts').then((module) => module.scatterRuntime)

interface ModelScatterChartProps {
  readonly spec: ModelScatterSpec
  readonly loader?: ScatterChartLoader
}

type LoadStatus = 'loading' | 'ready' | 'failed'

/**
 * 모델별 혼합 단가와 성능 지표의 산점도다. 점 색은 품질 등급이고, 큰 점은 기준 업무에 선택한 대안의 모델이며, 점선은
 * 파레토 선이다. 범례는 HTML로 제공하고, 화면 낭독기용 요약은 그래프의 설명(aria-describedby)으로 연결한다. 그래프
 * 라이브러리를 불러오지 못하면, 대체 문구를 표시하고, 표는 그대로 사용할 수 있다.
 */
export function ModelScatterChart({ spec, loader = loadScatterRuntime }: ModelScatterChartProps) {
  const element = useRef<HTMLDivElement>(null)
  const chart = useRef<MountedScatterChart | undefined>(undefined)
  const [status, setStatus] = useState<LoadStatus>('loading')
  const summaryId = useId()
  const copy = COPY.modelsPage

  useEffect(() => {
    let cancelled = false
    loader().then(
      (runtime) => {
        if (cancelled || element.current === null) {
          return
        }
        chart.current = runtime.mount(element.current)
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
      const observer = new MutationObserver(() => chart.current?.render(spec))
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
      <p className={styles.hint}>{copy.chartHint}</p>
      <ul aria-label={copy.legend} className={styles.legend}>
        {spec.tiers.map((tier) => (
          <li
            key={tier.tier ?? 'unclassified'}
            className={styles.legendItem}
            style={{ '--swatch': `var(${tier.color})` } as React.CSSProperties}
          >
            <span aria-hidden="true" className={styles.swatch} />
            {tier.label}
          </li>
        ))}
        <li className={styles.legendItem}>
          <span aria-hidden="true" className={styles.frontierSwatch} />
          {copy.frontierLegend}
        </li>
        <li className={styles.legendItem}>
          <span aria-hidden="true" className={styles.selectedSwatch} />
          {copy.selectedLegend}
        </li>
      </ul>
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
