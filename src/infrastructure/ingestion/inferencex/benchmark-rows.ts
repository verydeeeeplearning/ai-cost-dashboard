import { InvalidInputError } from '@/domain/errors/domain-error'
import type { TailLatencyKind, TailLatencyMetric } from '@/domain/goodput/tail-latency'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  benchmarkRowsSchema,
  INFERENCEX_TAIL_FIELDS,
  INFERENCEX_RAW_ROW_HASH_VERSION,
  inferenceXTailDecimalText,
} from './inferencex-schema'
import type { BenchmarkTailLatencyRow } from '@/domain/platform/benchmarks/benchmark-group'
import type { BenchmarkRow } from '@/domain/platform/benchmarks/benchmark-group'
import { Decimal } from '@/domain/value-objects/decimal'
import { normalizeHardwareKey } from '@/domain/value-objects/gpu-hardware'
import type { InferenceXBenchmarkRow } from './inferencex-schema'

/** legacy 곡선의 평균·처리량 기록 자릿수다. p99에는 이 반올림을 적용하지 않는다. */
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
  const tail =
    raw.rawRowEvidence !== undefined ||
    INFERENCEX_TAIL_FIELDS.some(({ field }) => Object.hasOwn(raw.metrics, field))
      ? inferenceXTailLatencyRowOf(raw)
      : undefined
  return {
    ...(tail === undefined ? {} : { tailLatency: tail }),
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

/** 동일 원시 행·hash·정규화 필드를 재대사한 뒤 새 tail leaf가 읽는 입력을 반환한다. */
export function inferenceXTailLatencyRowOf(raw: InferenceXBenchmarkRow): BenchmarkTailLatencyRow {
  const evidence = raw.rawRowEvidence
  const invalid = () =>
    new InvalidInputError('rawRowEvidence', '수입 parser의 같은 원시 행·hash·지표 근거가 필요하다.')
  if (
    evidence === undefined ||
    evidence === null ||
    typeof evidence !== 'object' ||
    Array.isArray(evidence) ||
    evidence.hashVersion !== INFERENCEX_RAW_ROW_HASH_VERSION ||
    typeof evidence.canonicalJson !== 'string' ||
    (typeof raw.id === 'number' && !Number.isSafeInteger(raw.id))
  )
    throw invalid()
  let restored: InferenceXBenchmarkRow
  try {
    const parsed = benchmarkRowsSchema.safeParse([JSON.parse(evidence.canonicalJson)])
    if (!parsed.success) throw invalid()
    restored = parsed.data[0]!
  } catch {
    throw invalid()
  }
  const original = restored.rawRowEvidence!
  if (
    evidence.rowId !== original.rowId ||
    evidence.rawRowHash !== original.rawRowHash ||
    evidence.canonicalJson !== original.canonicalJson ||
    canonicalJson({ ...raw, rawRowEvidence: undefined }) !==
      canonicalJson({ ...restored, rawRowEvidence: undefined })
  )
    throw invalid()
  const ref = { rowId: original.rowId, rawRowHash: original.rawRowHash }
  const metric = (kind: TailLatencyKind): TailLatencyMetric | null => {
    const chosen = INFERENCEX_TAIL_FIELDS.find(
      ({ kind: metricKind, field }) =>
        metricKind === kind && raw.metrics[field] !== undefined && raw.metrics[field] !== null,
    )
    if (chosen === undefined) return null
    const value = raw.metrics[chosen.field]
    if (value === undefined || value === null) return null
    return Object.freeze({
      kind,
      statistic: 'p99',
      value: inferenceXTailDecimalText(value),
      unit: chosen.unit,
      sourceField: '/metrics/' + chosen.field,
      row: Object.freeze({ ...ref }),
    })
  }
  return Object.freeze({
    ...ref,
    rawRowCanonicalJson: original.canonicalJson,
    rawRowHashVersion: original.hashVersion,
    ttftP99: metric('ttft'),
    itlP99: metric('itl'),
  })
}
