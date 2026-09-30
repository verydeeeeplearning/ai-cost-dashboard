import type { BenchmarkRow } from '@/domain/platform/benchmarks/benchmark-group'
import { Decimal } from '@/domain/value-objects/decimal'
import { normalizeHardwareKey } from '@/domain/value-objects/gpu-hardware'
import type { InferenceXBenchmarkRow } from './inferencex-schema'

/** 측정값을 기록하는 소수 자릿수다. 원문은 부동소수이며, 6자리 아래는 측정 오차보다 작다. */
const RECORDED_DIGITS = 6

/** 곡선에 넣지 않는 원문 행의 사유다. */
export type InferenceXExclusion =
  | 'OTHER_MODEL_KEY'
  | 'AGENTIC_SCENARIO'
  | 'UNKNOWN_HARDWARE'
  | 'MISSING_SEQUENCE_LENGTH'
  | 'MISSING_THROUGHPUT'

/**
 * 원문 행을 곡선에 넣지 않는 사유다. 요청한 모델 키와 다른 행, 에이전트 시나리오(agentic_traces), 등록하지 않은
 * 하드웨어, 입력·출력 길이가 없는 행, GPU당 처리량이 없는 행은 고정 길이 곡선으로 바꾸지 않는다.
 */
export function inferenceXExclusionOf(
  raw: InferenceXBenchmarkRow,
  modelKey: string,
  knownHardware: (hardwareId: string) => boolean,
): InferenceXExclusion | undefined {
  if (raw.model !== modelKey) return 'OTHER_MODEL_KEY'
  if (raw.benchmark_type !== 'single_turn') return 'AGENTIC_SCENARIO'
  if (!knownHardware(normalizeHardwareKey(raw.hardware))) return 'UNKNOWN_HARDWARE'
  if (raw.isl === null || raw.osl === null) return 'MISSING_SEQUENCE_LENGTH'
  if (raw.metrics.tput_per_gpu === undefined) return 'MISSING_THROUGHPUT'
  return undefined
}

/**
 * 고정 길이 원문 행을 측정 행으로 바꾼다. 처리량은 입력·출력을 합한 물리 GPU 1개의 초당 토큰(tput_per_gpu)이고,
 * 응답 속도는 평균 사용자당 초당 토큰(mean_intvty)이다. GPU 수로 다시 나누거나 p99 지표로 대체하지 않는다.
 */
export function inferenceXRowOf(raw: InferenceXBenchmarkRow): BenchmarkRow {
  const { mean_intvty: interactivity, tput_per_gpu: throughput } = raw.metrics
  return {
    model: raw.model,
    hardware: raw.hardware,
    framework: raw.framework,
    precision: raw.precision,
    specDecoding: raw.spec_method,
    disaggregated: raw.disagg,
    benchmarkType: 'fixed',
    isl: raw.isl,
    osl: raw.osl,
    date: raw.date,
    concurrency: raw.conc,
    tputPerGpu: Decimal.parse(recordedDecimal(throughput ?? 0)),
    ...(interactivity === undefined
      ? {}
      : { meanInteractivity: Decimal.parse(recordedDecimal(interactivity)) }),
    ...(typeof raw.run_url === 'string' && raw.run_url.startsWith('https://')
      ? { runUrl: raw.run_url }
      : {}),
  }
}

/** 부동소수를 소수 6자리 이하의 10진 문자열로 바꾼다. 끝의 0은 제거한다. */
export function recordedDecimal(value: number): string {
  const fixed = value.toFixed(RECORDED_DIGITS)
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed
}
