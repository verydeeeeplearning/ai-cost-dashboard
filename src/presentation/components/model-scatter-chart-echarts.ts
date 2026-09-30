import { LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerModules } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import type { ThemeColors } from './hardware-curve-chart-option'
import { scatterOptionOf } from './model-scatter-chart-option'
import type { ScatterChartRuntime } from './model-scatter-chart-runtime'

// 모델 성능 화면에서만 동적으로 불러오는 ECharts 연결이다(L9). 산점도, 파레토 선, 좌표축, 정보 상자만 등록한다.
registerModules([ScatterChart, LineChart, GridComponent, TooltipComponent, SVGRenderer])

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

export const scatterRuntime: ScatterChartRuntime = {
  mount(element) {
    const chart = init(element, undefined, { renderer: 'svg' })
    return {
      render(spec) {
        chart.setOption(scatterOptionOf(spec, themeColors(element)), {
          notMerge: false,
          replaceMerge: ['series'],
        })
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
