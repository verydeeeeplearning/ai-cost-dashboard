import type { Decimal } from '@/domain/value-objects/decimal'

/**
 * 벤치마크 시나리오다. fixed는 입력(ISL)·출력(OSL) 길이가 고정된 시나리오이고, agentx는 길이가 없는 에이전트 작업
 * 시나리오다. active는 현재 측정하는 시나리오이며, 중단된 시나리오도 과거 측정값을 조회할 수 있다.
 */
export interface BenchmarkScenario {
  readonly id: string
  readonly benchmarkType: 'fixed' | 'agentx'
  readonly isl: number | null
  readonly osl: number | null
  readonly active: boolean
}

/** 업무의 요청당 입력·출력 토큰 수다. */
export interface WorkloadLength {
  readonly inputTokens: Decimal
  readonly outputTokens: Decimal
}

export interface ScenarioLengthMatch {
  readonly scenario: BenchmarkScenario
  /** 업무 길이와 측정 길이의 로그 거리다. 0이면, 같은 길이다. */
  readonly distance: number
  /** 거리가 0이 아니면, 가장 가까운 시나리오의 측정값을 사용한 근사값이다(D2). */
  readonly approximated: boolean
  readonly workload: { readonly inputTokens: string; readonly outputTokens: string }
  readonly measured: { readonly isl: number; readonly osl: number }
}

/** 거리를 비교하는 허용 오차다. 소수 12자리 안에서 같으면, 같은 거리로 본다. */
const DISTANCE_TOLERANCE = 1e-12

/**
 * 업무 길이에 가장 가까운 고정 길이 시나리오를 선택한다. 거리는 √(ln(입력/ISL)² + ln(출력/OSL)²)이며, 입력과 출력의
 * 비율 차이를 대칭으로 평가한다(K6). 거리가 허용 오차 안에서 같으면, 활성 시나리오를, 다음으로 목록 순서가 앞선
 * 시나리오를 선택한다. AgentX 시나리오는 길이가 없으므로, 자동으로 선택하지 않는다. 고정 길이 시나리오가 없으면,
 * 결과가 없다.
 */
export function matchScenarioLength(
  workload: WorkloadLength,
  scenarios: readonly BenchmarkScenario[],
): ScenarioLengthMatch | undefined {
  const input = Number(workload.inputTokens.toString())
  const output = Number(workload.outputTokens.toString())
  let best: { scenario: BenchmarkScenario; isl: number; osl: number; distance: number } | undefined
  for (const scenario of scenarios) {
    const { isl, osl } = scenario
    if (scenario.benchmarkType !== 'fixed' || isl === null || osl === null) {
      continue
    }
    const distance = Math.hypot(Math.log(input / isl), Math.log(output / osl))
    const closer =
      best === undefined ||
      distance < best.distance - DISTANCE_TOLERANCE ||
      (Math.abs(distance - best.distance) <= DISTANCE_TOLERANCE &&
        scenario.active &&
        !best.scenario.active)
    if (closer) {
      best = { scenario, isl, osl, distance }
    }
  }
  if (best === undefined) {
    return undefined
  }
  const distance = best.distance <= DISTANCE_TOLERANCE ? 0 : best.distance
  return Object.freeze({
    scenario: best.scenario,
    distance,
    approximated: distance !== 0,
    workload: Object.freeze({
      inputTokens: workload.inputTokens.toString(),
      outputTokens: workload.outputTokens.toString(),
    }),
    measured: Object.freeze({ isl: best.isl, osl: best.osl }),
  })
}
