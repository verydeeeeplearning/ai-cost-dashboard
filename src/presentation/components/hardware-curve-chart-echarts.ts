import { LineChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components'
import { init, use as registerModules } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import type { ChartRuntime } from './hardware-curve-chart-runtime'
import { echartsOptionOf, type ThemeColors } from './hardware-curve-chart-option'

// 비교 화면에서만 동적으로 불러오는 ECharts 연결이다. 필요한 모듈(선 그래프, 좌표축, 범례, 정보 상자, 확대, 기준선,
// 구간 음영, 접근성 설명)만 등록한다(H7). 측정점을 문서 요소로 그리도록 SVG 렌더러를 사용한다.
registerModules([
  LineChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  AriaComponent,
  SVGRenderer,
])

/** 화면 테마 토큰의 색이다. 토큰이 없으면 대체 색을 사용한다. */
function themeColors(element: HTMLElement): ThemeColors {
  const style = getComputedStyle(element)
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    resolve: (name: string) => token(name, '#6b7280'),
    ink: token('--ink', '#121519'),
    ink2: token('--ink-2', '#444b56'),
    muted: token('--muted', '#5f6670'),
    line: token('--line', '#dcdfe4'),
    surface: token('--surface', '#ffffff'),
    accent: token('--accent', '#5847d6'),
  }
}

export const echartsRuntime: ChartRuntime = {
  mount(element, handlers) {
    const chart = init(element, undefined, { renderer: 'svg' })
    let idByName = new Map<string, string>()
    chart.on('legendselectchanged', (event) => {
      const { name, selected } = event as { name: string; selected: Record<string, boolean> }
      const hardwareId = idByName.get(name)
      if (hardwareId !== undefined) {
        handlers.onLegendToggle(hardwareId, selected[name] !== false)
      }
    })
    chart.getZr().on('click', (event) => {
      const pixel = [event.offsetX, event.offsetY]
      if (!chart.containPixel('grid', pixel)) {
        return
      }
      const [interactivity] = chart.convertFromPixel('grid', pixel) as number[]
      if (interactivity !== undefined && Number.isFinite(interactivity) && interactivity > 0) {
        handlers.onPick(interactivity)
      }
    })
    return {
      render(spec) {
        idByName = new Map(spec.series.map(({ name, hardwareId }) => [name, hardwareId]))
        chart.setOption(echartsOptionOf(spec, themeColors(element)), {
          notMerge: false,
          replaceMerge: ['series'],
        })
      },
      resetZoom() {
        chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
      },
      resize() {
        chart.resize()
      },
      dispose() {
        chart.dispose()
      },
    }
  },
}
