import type { HardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'

// 곡선 그래프 컴포넌트와 그래프 라이브러리 연결이 함께 사용하는 형식이다. 연결 모듈은 동적으로 불러오므로, 두 모듈이
// 서로를 가져오지 않도록 형식을 따로 둔다.

/** 그래프에서 사용자가 한 조작이다. */
export interface ChartHandlers {
  /** 그래프를 누른 위치의 응답 속도(사용자당 초당 토큰)다. */
  readonly onPick: (interactivity: number) => void
  readonly onLegendToggle: (hardwareId: string, visible: boolean) => void
}

export interface MountedChart {
  readonly render: (spec: HardwareChartSpec) => void
  readonly resetZoom: () => void
  readonly resize: () => void
  readonly dispose: () => void
}

/** 그래프 라이브러리의 연결이다. 라이브러리를 바꾸면 이 연결만 바꾼다. */
export interface ChartRuntime {
  readonly mount: (element: HTMLElement, handlers: ChartHandlers) => MountedChart
}

export type ChartLoader = () => Promise<ChartRuntime>
