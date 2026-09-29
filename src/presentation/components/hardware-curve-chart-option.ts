import type { EChartsCoreOption } from 'echarts/core'
import { COPY } from '@/presentation/copy'
import type {
  HardwareChartSpec,
  PointTooltip,
} from '@/presentation/view-models/hardware-curve-chart'

// 그래프 설정(HardwareChartSpec)을 ECharts 설정으로 바꾼다. 라이브러리를 불러오지 않는 순수 함수이므로, 라이브러리
// 없이 시험할 수 있다. 운영점 세로선과 곡선 교차선, 구간별 최저 비용 띠는 데이터가 없는 보조 계열에 둔다. 구간별 최저
// 비용 띠는 범례와 그림 영역 사이의 별도 줄에 그린다. 따라서 색 띠는 곡선과 운영점 표시를 가리지 않고, 첫 구간 왼쪽의
// 이름표와 마우스 설명으로 의미를 표시한다.

export interface ThemeColors {
  /** 색 토큰 이름(예를 들어 --series-3)을 색 값으로 바꾼다. */
  readonly resolve: (token: string) => string
  readonly ink: string
  readonly ink2: string
  readonly muted: string
  readonly line: string
  readonly surface: string
  readonly accent: string
}

export const MARKS_SERIES_ID = '__marks'

/**
 * 그래프 위쪽의 배치(픽셀)다. 위에서부터 범례(0~24), 구간별 최저 비용 띠, 세로축 이름, 운영점 표시를 각각 다른 줄에
 * 둔다. 따라서 운영점이 그림 영역의 왼쪽 끝에 있어도 세로축 이름과 운영점 표시가 겹치지 않는다. 그림 영역은
 * GRID_TOP에서 시작한다.
 */
const BAND_TOP = 32
const BAND_HEIGHT = 8
const GRID_TOP = 80
const Y_NAME_GAP = 22

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/** 측정점 정보 상자의 HTML이다. 실행 링크는 https 주소일 때만 링크로 표시한다. */
export function tooltipHtml(tooltip: PointTooltip): string {
  const lines = [
    `<strong>${escapeHtml(tooltip.hardware)}</strong>`,
    escapeHtml(`${tooltip.config} · ${tooltip.precision}`),
    escapeHtml(`${tooltip.interactivity} · ${tooltip.value}`),
    escapeHtml(`${tooltip.concurrency} · ${tooltip.measuredAt}`),
    tooltip.runUrl !== undefined && /^https:\/\/\S+$/.test(tooltip.runUrl)
      ? `<a href="${escapeHtml(tooltip.runUrl)}" target="_blank" rel="noreferrer noopener">${escapeHtml(COPY.hardwarePage.runLink)}</a>`
      : '',
    `<small>${escapeHtml(tooltip.source)}</small>`,
  ]
  return lines.filter((line) => line !== '').join('<br>')
}

/** 구간별 최저 비용 띠의 마우스 설명 HTML이다. 색 띠의 기준이 세로축 지표와 다르다는 점을 함께 표시한다. */
export function envelopeTooltipHtml(description: string): string {
  return `<strong>${escapeHtml(description)}</strong><br><small>${escapeHtml(COPY.hardwarePage.envelopeBasis)}</small>`
}

/** 투명도를 적용한 색이다. 색 값이 #rrggbb가 아니면 그대로 사용한다. */
function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color)
  if (match === null) {
    return color
  }
  const value = Number.parseInt(match[1] as string, 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

export function echartsOptionOf(spec: HardwareChartSpec, colors: ThemeColors): EChartsCoreOption {
  const axisStyle = {
    nameTextStyle: { color: colors.ink2 },
    axisLabel: { color: colors.muted },
    axisLine: { lineStyle: { color: colors.line } },
    splitLine: { lineStyle: { color: colors.line } },
  }
  const series = spec.series.map((item) => {
    const color = colors.resolve(item.color)
    return {
      id: item.hardwareId,
      name: item.name,
      type: 'line',
      showSymbol: true,
      symbolSize: 7,
      emphasis: { focus: 'series' },
      lineStyle: { color, width: 2.5, type: item.lineStyle },
      itemStyle: { color, borderColor: colors.surface, borderWidth: 1 },
      data: item.points.map((point) => ({ value: [point.x, point.y], tooltip: point.tooltip })),
    }
  })
  const bands = spec.envelope.filter((band) => band.color !== undefined)
  const marks = {
    id: MARKS_SERIES_ID,
    name: MARKS_SERIES_ID,
    type: 'line',
    data: [],
    markLine: {
      silent: true,
      symbol: 'none',
      animation: false,
      data: [
        {
          xAxis: spec.operatingPoint.x,
          lineStyle: { color: colors.accent, width: 2, type: 'solid' },
          label: { formatter: spec.operatingPoint.label, color: colors.accent, position: 'end' },
        },
        ...spec.crossings.map((crossing) => ({
          xAxis: crossing.x,
          lineStyle: { color: colors.muted, width: 1, type: 'dotted' },
          label: { show: false },
        })),
      ],
    },
    // 색 띠에 마우스를 올리면 설명을 표시하도록 silent를 끈다. 이름표는 첫 구간의 왼쪽에만 표시한다.
    markArea: {
      silent: false,
      label: { show: false },
      emphasis: { disabled: true },
      data: bands.map((band, index) => [
        {
          name: band.description,
          xAxis: band.from,
          y: BAND_TOP,
          itemStyle: { color: withAlpha(colors.resolve(band.color as string), 0.85) },
          ...(index === 0
            ? {
                label: {
                  show: true,
                  position: 'left',
                  formatter: COPY.hardwarePage.envelopeMark,
                  color: colors.ink2,
                  fontSize: 12,
                  fontWeight: 600,
                },
              }
            : {}),
        },
        { xAxis: band.to, y: BAND_TOP + BAND_HEIGHT },
      ]),
    },
  }
  return {
    animation: false,
    aria: { enabled: true, label: { description: spec.summary } },
    textStyle: { fontFamily: 'inherit', color: colors.ink },
    grid: { left: 72, right: 32, top: GRID_TOP, bottom: 64 },
    legend: {
      type: 'scroll',
      top: 0,
      data: spec.series.map(({ name }) => name),
      selected: Object.fromEntries(spec.series.map(({ name, hidden }) => [name, !hidden])),
      textStyle: { color: colors.ink2 },
    },
    tooltip: {
      trigger: 'item',
      enterable: true,
      confine: true,
      backgroundColor: colors.surface,
      borderColor: colors.line,
      textStyle: { color: colors.ink },
      formatter: (params: {
        componentType?: string
        name?: string
        data?: { tooltip?: PointTooltip }
      }) => {
        if (params.componentType === 'markArea') {
          return params.name === undefined || params.name === ''
            ? ''
            : envelopeTooltipHtml(params.name)
        }
        return params.data?.tooltip === undefined ? '' : tooltipHtml(params.data.tooltip)
      },
    },
    xAxis: {
      type: 'value',
      name: spec.xAxis.label,
      nameLocation: 'middle',
      nameGap: 36,
      scale: true,
      ...axisStyle,
    },
    yAxis: {
      type: spec.yAxis.scale === 'log' ? 'log' : 'value',
      name: spec.yAxis.label,
      nameLocation: 'end',
      nameGap: Y_NAME_GAP,
      scale: spec.yAxis.scale === 'log',
      ...axisStyle,
    },
    dataZoom: [
      { type: 'inside', xAxisIndex: 0, filterMode: 'none' },
      { type: 'inside', yAxisIndex: 0, filterMode: 'none' },
    ],
    series: [...series, marks],
  }
}
