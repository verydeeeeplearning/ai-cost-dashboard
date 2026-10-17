import type { EChartsCoreOption } from 'echarts/core'
import type {
  ModelScatterSpec,
  ScatterTooltip,
} from '@/presentation/view-models/model-scatter-chart'
import type { ThemeColors } from './hardware-curve-chart-option'

// 산점도 설정(ModelScatterSpec)을 ECharts 설정으로 바꾼다. 라이브러리를 불러오지 않는 순수 함수이므로, 라이브러리
// 없이 시험할 수 있다. 점이 많아 이름표가 겹치지 않도록, 파레토 선의 모델과 선택한 대안의 모델만 이름표를 표시하고,
// 그래도 겹치는 이름표는 숨긴다.

export const FRONTIER_SERIES_ID = '__frontier'

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/** 점 정보 상자의 HTML이다. 가격 출처와 성능 출처를 마지막 줄 2개에 둔다. */
export function scatterTooltipHtml(tooltip: ScatterTooltip): string {
  return [
    `<strong>${escapeHtml(tooltip.model)}</strong>`,
    escapeHtml(tooltip.tier),
    escapeHtml(tooltip.score),
    escapeHtml(tooltip.price),
    `<small>${escapeHtml(tooltip.priceSource)}</small>`,
    `<small>${escapeHtml(tooltip.performanceSource)}</small>`,
  ].join('<br>')
}

interface TooltipParams {
  readonly data?: { readonly tooltip?: ScatterTooltip }
}

export function scatterOptionOf(spec: ModelScatterSpec, colors: ThemeColors): EChartsCoreOption {
  const axisText = { color: colors.muted, fontSize: 13 }
  return {
    animation: false,
    grid: { left: 64, right: 104, top: 40, bottom: 56 },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (params: TooltipParams) =>
        params.data?.tooltip === undefined ? '' : scatterTooltipHtml(params.data.tooltip),
    },
    xAxis: {
      type: 'log',
      name: spec.xAxis.label,
      nameLocation: 'middle',
      nameGap: 34,
      nameTextStyle: { color: colors.ink2, fontSize: 13 },
      axisLabel: { ...axisText, formatter: (value: number) => `$${value}` },
      axisLine: { lineStyle: { color: colors.line } },
      splitLine: { lineStyle: { color: colors.line, type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      scale: true,
      name: spec.yAxis.label,
      nameTextStyle: { color: colors.ink2, fontSize: 13, align: 'left' },
      axisLabel: axisText,
      axisLine: { lineStyle: { color: colors.line } },
      splitLine: { lineStyle: { color: colors.line, type: 'dashed' } },
    },
    series: [
      {
        id: FRONTIER_SERIES_ID,
        type: 'line',
        data: spec.frontier.map(({ x, y }) => [x, y]),
        showSymbol: false,
        silent: true,
        z: 1,
        lineStyle: { color: colors.accent, width: 1.5, type: 'dashed' },
        tooltip: { show: false },
      },
      ...spec.tiers.map(({ tier, label, color }) => ({
        id: `tier-${tier}`,
        name: label,
        type: 'scatter',
        z: 2,
        // 이름표가 겹치면 뒤의 이름표를 숨긴다. 숨긴 모델의 이름은 정보 상자와 표에서 확인한다.
        labelLayout: { hideOverlap: true },
        emphasis: { label: { show: true } },
        data: spec.points
          .filter((point) => point.tier === tier)
          .map((point) => ({
            value: [point.x, point.y],
            name: point.name,
            tooltip: point.tooltip,
            symbolSize: point.selected ? 16 : 10,
            itemStyle: {
              color: colors.resolve(color),
              borderColor: point.selected ? colors.ink : colors.surface,
              borderWidth: point.selected ? 2 : 1,
            },
            label: {
              show: point.onFrontier || point.selected,
              formatter: point.name,
              position: 'right',
              fontSize: 13,
              color: colors.ink2,
            },
          })),
      })),
    ],
  }
}
