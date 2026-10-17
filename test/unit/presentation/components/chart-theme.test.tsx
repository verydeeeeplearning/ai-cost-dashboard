import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'
import { HardwareCurveChart } from '@/presentation/components/hardware-curve-chart'
import { ModelScatterChart } from '@/presentation/components/model-scatter-chart'
import { hardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'
import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'
import { hardwareView } from '../../../support/hardware-view'

afterEach(() => document.documentElement.removeAttribute('data-theme'))

describe('기존 차트 인스턴스의 명시 테마 전환', () => {
  it.each(['hardware', 'model'] as const)(
    '%s 차트는 같은 선택·수치로 다시 그리고 unmount 뒤에는 반응하지 않습니다',
    async (kind) => {
      const renderChart = vi.fn(),
        dispose = vi.fn(),
        resetZoom = vi.fn()
      const mount = vi.fn(() => ({ render: renderChart, resize: vi.fn(), dispose, resetZoom }))
      const loader = vi.fn(async () => ({ mount }))
      const hardware = hardwareChartSpec(hardwareView(), {
        metric: 'throughput',
        hidden: new Set(['mi355x']),
      })
      const model: ModelScatterSpec = {
        xAxis: { label: '비용', scale: 'log' },
        yAxis: { label: '품질' },
        points: [],
        frontier: [],
        tiers: [],
        summary: '미확인 표본',
      }
      const picked = vi.fn(),
        legend = vi.fn()
      const view = render(
        kind === 'hardware' ? (
          <HardwareCurveChart
            spec={hardware}
            loader={loader}
            onPick={picked}
            onLegendToggle={legend}
          />
        ) : (
          <ModelScatterChart spec={model} loader={loader} />
        ),
      )
      await waitFor(() => expect(renderChart).toHaveBeenCalledTimes(1))
      await act(async () => document.documentElement.setAttribute('data-unrelated', 'changed'))
      expect(renderChart).toHaveBeenCalledTimes(1)
      await act(async () => document.documentElement.setAttribute('data-theme', 'dark'))
      await waitFor(() => expect(renderChart).toHaveBeenCalledTimes(2))
      expect(renderChart.mock.calls[1]![0]).toBe(kind === 'hardware' ? hardware : model)
      if (kind === 'hardware') expect(renderChart.mock.calls[1]![1]).toBe(true)
      expect(loader).toHaveBeenCalledTimes(1)
      expect(mount).toHaveBeenCalledTimes(1)
      expect(resetZoom).not.toHaveBeenCalled()
      expect(picked).not.toHaveBeenCalled()
      expect(legend).not.toHaveBeenCalled()
      view.unmount()
      await act(async () => document.documentElement.setAttribute('data-theme', 'light'))
      expect(renderChart).toHaveBeenCalledTimes(2)
      expect(dispose).toHaveBeenCalledTimes(1)
      document.documentElement.removeAttribute('data-unrelated')
    },
  )
})
