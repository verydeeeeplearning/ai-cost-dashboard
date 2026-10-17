import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ScatterChart } from 'echarts/charts'
import { LabelLayout } from 'echarts/features'
import { echartsRuntime } from '@/presentation/components/hardware-curve-chart-echarts'
import { scatterRuntime } from '@/presentation/components/model-scatter-chart-echarts'
import { hardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'
import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'
import { hardwareView } from '../../../support/hardware-view'

const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  dispatchAction: vi.fn(),
  getZr: () => ({ on: vi.fn() }),
  resize: vi.fn(),
  dispose: vi.fn(),
}))
const registeredModules = vi.hoisted(() => [] as unknown[][])
vi.mock('echarts/core', () => ({
  init: () => chart,
  use: (modules: unknown[]) => registeredModules.push(modules),
}))

beforeEach(() => {
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (element) => (element as HTMLElement).style,
  )
})
afterEach(() => vi.restoreAllMocks())

describe('ECharts 테마 토큰 갱신', () => {
  it('산점도는 겹치는 이름표를 숨기는 ECharts 모듈을 등록합니다', () => {
    expect(registeredModules).toContainEqual(expect.arrayContaining([ScatterChart, LabelLayout]))
  })

  it('하드웨어 색은 새 토큰을 읽고 테마 전환은 현재 확대 범위를 덮어쓰지 않습니다', () => {
    chart.setOption.mockClear()
    const element = document.createElement('div')
    element.style.setProperty('--surface', '#ffffff')
    const spec = hardwareChartSpec(hardwareView(), {
      metric: 'throughput',
      hidden: new Set(['mi355x']),
    })
    const mounted = echartsRuntime.mount(element, { onPick: vi.fn() })
    mounted.render(spec)
    const first = chart.setOption.mock.calls[0]![0]
    expect(first.tooltip.backgroundColor).toBe('#ffffff')
    expect(first.dataZoom).toBeDefined()
    element.style.setProperty('--surface', '#14181d')
    mounted.render(spec, true)
    const second = chart.setOption.mock.calls[1]![0]
    expect(second.tooltip.backgroundColor).toBe('#14181d')
    expect(second).not.toHaveProperty('dataZoom')
    expect(second.series.map((series: { data?: unknown }) => series.data)).toEqual(
      first.series.map((series: { data?: unknown }) => series.data),
    )
    expect(chart.dispatchAction).not.toHaveBeenCalled()
  })
  it('모델 산점도의 색을 갱신해도 같은 선택과 좌표를 유지합니다', () => {
    chart.setOption.mockClear()
    const element = document.createElement('div')
    const spec: ModelScatterSpec = {
      xAxis: { label: '비용', scale: 'log' },
      yAxis: { label: '품질' },
      points: [
        {
          modelId: 'selected-model',
          name: '선택 모델',
          x: 0.1,
          y: 140,
          tier: 'balanced',
          color: '--series-1',
          selected: true,
          onFrontier: true,
          tooltip: {
            model: '선택 모델',
            tier: 'Balanced',
            score: '140',
            price: '0.1',
            priceSource: '합성',
            performanceSource: '합성',
          },
        },
      ],
      frontier: [],
      tiers: [{ tier: 'balanced', label: 'Balanced', color: '--series-1' }],
      summary: '표본 미확인',
    }
    const mounted = scatterRuntime.mount(element)
    element.style.setProperty('--surface', '#ffffff')
    element.style.setProperty('--muted', '#222222')
    mounted.render(spec)
    element.style.setProperty('--surface', '#14181d')
    element.style.setProperty('--muted', '#dddddd')
    mounted.render(spec)
    expect(chart.setOption.mock.calls[0]![0].xAxis.axisLabel.color).toBe('#222222')
    expect(chart.setOption.mock.calls[1]![0].xAxis.axisLabel.color).toBe('#dddddd')
    const point = chart.setOption.mock.calls[1]![0].series[1].data[0]
    expect(point.value).toEqual([0.1, 140])
    expect(point.symbolSize).toBe(16)
    expect(point.label.show).toBe(true)
    expect(chart.setOption.mock.calls[1]![1]).toMatchObject({ notMerge: false })
  })
})
