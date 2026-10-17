import { describe, expect, it } from 'vitest'
import {
  FRONTIER_SERIES_ID,
  scatterOptionOf,
  scatterTooltipHtml,
} from '@/presentation/components/model-scatter-chart-option'
import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'

const tooltip = {
  model: 'A<b> · Lab',
  tier: 'Balanced',
  score: 'ECI 140',
  price: '혼합 단가 $0.14',
  priceSource: '가격: 합성',
  performanceSource: '성능: Epoch AI',
}

const spec: ModelScatterSpec = {
  xAxis: { label: 'x', scale: 'log' },
  yAxis: { label: 'y' },
  points: [
    {
      modelId: 'a',
      name: 'A',
      x: 0.1,
      y: 140,
      tier: 'balanced',
      color: '--series-1',
      selected: true,
      onFrontier: false,
      tooltip,
    },
    {
      modelId: 'b',
      name: 'B',
      x: 1,
      y: 150,
      tier: 'flagship',
      color: '--series-6',
      selected: false,
      onFrontier: true,
      tooltip,
    },
    {
      modelId: 'c',
      name: 'C',
      x: 2,
      y: 120,
      tier: 'balanced',
      color: '--series-1',
      selected: false,
      onFrontier: false,
      tooltip,
    },
  ],
  frontier: [{ x: 1, y: 150 }],
  tiers: [
    { tier: 'basic', label: 'Basic', color: '--series-3' },
    { tier: 'balanced', label: 'Balanced', color: '--series-1' },
    { tier: 'flagship', label: 'Flagship', color: '--series-6' },
  ],
  summary: '',
}

const colors = {
  resolve: (token: string) => `color(${token})`,
  ink: 'ink',
  ink2: 'ink2',
  muted: 'muted',
  line: 'line',
  surface: 'surface',
  accent: 'accent',
}

describe('scatterOptionOf', () => {
  it('x축은 로그 척도이고, 파레토 선 계열 뒤에 등급별 산점도 계열을 두며, 파레토 선과 선택 모델만 이름표를 표시한다', () => {
    // Act
    const option = scatterOptionOf(spec, colors) as {
      xAxis: { type: string }
      series: {
        id: string
        data: { name?: string; symbolSize?: number; label?: { show: boolean } }[]
      }[]
    }

    // Assert
    expect(option.xAxis.type).toBe('log')
    expect(option.series.map(({ id }) => id)).toEqual([
      FRONTIER_SERIES_ID,
      'tier-basic',
      'tier-balanced',
      'tier-flagship',
    ])
    const balanced = option.series[2]!.data
    expect(balanced.map(({ name, symbolSize, label }) => [name, symbolSize, label?.show])).toEqual([
      ['A', 16, true],
      ['C', 10, false],
    ])
    expect(option.series[3]!.data[0]?.label?.show).toBe(true)
    expect(option.series[2]).toMatchObject({ labelLayout: { hideOverlap: true } })
  })

  it('정보 상자의 문구를 HTML로 해석하지 않도록 바꾼다', () => {
    expect(scatterTooltipHtml(tooltip)).toContain('A&#60;b&#62; · Lab')
  })

  it('밀집한 점의 좌표와 전체 이름을 보존하고, 겹치는 이름표를 숨겨도 강조 상태에서 확인할 수 있습니다', () => {
    const denseSpec: ModelScatterSpec = {
      ...spec,
      points: spec.points.map((point) => ({
        ...point,
        x: 0.1,
        y: 140,
        name: `${point.name} 전체 모델 이름`,
        tooltip: { ...point.tooltip, model: `${point.name} 전체 모델 이름` },
      })),
    }
    const option = scatterOptionOf(denseSpec, colors) as {
      series: {
        labelLayout?: { hideOverlap: boolean }
        emphasis?: { label: { show: boolean } }
        data: {
          value: number[]
          name: string
          tooltip: typeof tooltip
          label: { formatter: string }
        }[]
      }[]
      tooltip: { formatter: (params: { data: { tooltip: typeof tooltip } }) => string }
    }
    const scatter = option.series.slice(1)

    expect(option.series[0]!.data).toEqual(spec.frontier.map(({ x, y }) => [x, y]))
    expect(scatter.every((series) => series.labelLayout?.hideOverlap)).toBe(true)
    expect(scatter.every((series) => series.emphasis?.label.show)).toBe(true)
    const points = scatter.flatMap((series) => series.data)
    expect(points).toHaveLength(denseSpec.points.length)
    for (const point of denseSpec.points) {
      const rendered = points.find(({ name }) => name === point.name)!
      expect(rendered.value).toEqual([point.x, point.y])
      expect(rendered.label.formatter).toBe(point.name)
      expect(rendered.tooltip).toEqual(point.tooltip)
      expect(option.tooltip.formatter({ data: rendered })).toContain(point.name)
    }
  })
})
