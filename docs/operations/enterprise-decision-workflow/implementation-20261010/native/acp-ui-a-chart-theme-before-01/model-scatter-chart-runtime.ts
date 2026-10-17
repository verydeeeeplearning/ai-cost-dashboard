import type { ModelScatterSpec } from '@/presentation/view-models/model-scatter-chart'

// 산점도 컴포넌트와 그래프 라이브러리 연결이 함께 사용하는 형식이다. 연결 모듈은 동적으로 불러오므로, 모듈 2개가
// 서로를 가져오지 않도록 형식을 따로 둔다.

export interface MountedScatterChart {
  readonly render: (spec: ModelScatterSpec) => void
  readonly resize: () => void
  readonly dispose: () => void
}

/** 그래프 라이브러리의 연결이다. 라이브러리를 바꾸면, 라이브러리 연결만 바꾼다. */
export interface ScatterChartRuntime {
  readonly mount: (element: HTMLElement) => MountedScatterChart
}

export type ScatterChartLoader = () => Promise<ScatterChartRuntime>
