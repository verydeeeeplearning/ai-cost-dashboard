import { LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components'
import { init, use as registerModules } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import type { ChartRuntime } from './hardware-curve-chart-runtime'
import { echartsOptionOf, type ThemeColors } from './hardware-curve-chart-option'

// 비교 화면에서만 동적으로 불러오는 ECharts 연결이다. 필요한 모듈(선 그래프, 좌표축, 정보 상자, 확대, 기준선, 구간
// 표시)만 등록한다(H7). 범례와 화면 낭독기용 설명은 키보드로 조작할 수 있도록 컴포넌트가 HTML로 제공한다. 측정점을
// 문서 요소로 그리도록 SVG 렌더러를 사용한다.
registerModules([
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  SVGRenderer,
])

/** 화면 테마 토큰의 색이다. 토큰이 없으면, 대체 색을 사용한다. */
function themeColors(element: HTMLElement): ThemeColors {
  const style = getComputedStyle(element)
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    resolve: (name: string) => token(name, '#6b7280'),
    ink: token('--ink', '#14181d'),
    ink2: token('--ink-2', '#3a424d'),
    muted: token('--muted', '#535b66'),
    line: token('--line', '#d9dee5'),
    surface: token('--surface', '#ffffff'),
    accent: token('--accent', '#0052a4'),
  }
}

export const echartsRuntime: ChartRuntime = {
  mount(element, handlers) {
    const chart = init(element, undefined, { renderer: 'svg' })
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
      render(spec, preserveView = false) {
        const option = echartsOptionOf(spec, themeColors(element))
        if (preserveView) delete option.dataZoom
        chart.setOption(option, {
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
