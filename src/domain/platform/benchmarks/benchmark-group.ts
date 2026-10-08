import type { TailLatencyRow } from '@/domain/goodput/tail-latency'
import type { Decimal } from '@/domain/value-objects/decimal'
import { normalizeHardwareKey } from '@/domain/value-objects/gpu-hardware'

/** parser가 보존한 정규 원시 행과 동일 행 p99다. 파싱 전 응답 바이트는 별도 원천 근거다. */
export interface BenchmarkTailLatencyRow extends TailLatencyRow {
  readonly rawRowCanonicalJson: string
  readonly rawRowHashVersion: 'inferencex-json-row/1'
}

/**
 * 공개 벤치마크의 측정 행 1개다. InferenceX의 벤치마크 행을 인프라 계층이 BenchmarkRow 형식으로 바꾼다. 처리량은 입력과
 * 출력을 합한 물리 GPU 1개의 초당 토큰(tput_per_gpu)이고, 응답 속도는 사용자당 평균 초당 토큰(mean_intvty)이다.
 */
export interface BenchmarkRow {
  /** parser 행은 같은 행 근거와 null p99도 전달한다. 수동 legacy 행은 유지한다. */
  readonly tailLatency?: BenchmarkTailLatencyRow
  readonly model: string
  /** 원본 하드웨어 키다. 예를 들어 h200_sxm이며, 그룹은 기본 키(h200)로 묶는다. */
  readonly hardware: string
  readonly framework: string
  readonly precision: string
  /** 추측 디코딩 방식이다. 예를 들어 none, mtp다. */
  readonly specDecoding: string
  /** 입력 처리(prefill)와 출력 처리(decode)를 다른 GPU에서 수행하는 구성이면, true다. */
  readonly disaggregated: boolean
  /** fixed는 입력·출력 길이가 고정된 시나리오, agentx는 에이전트 작업 시나리오다. */
  readonly benchmarkType: 'fixed' | 'agentx'
  readonly isl: number | null
  readonly osl: number | null
  /** 측정일(YYYY-MM-DD)이다. */
  readonly date: string
  readonly concurrency: number
  readonly tputPerGpu: Decimal
  readonly meanInteractivity?: Decimal
  /** 분리 구성의 입력·출력 처리량이다. 곡선에는 사용하지 않고 원문 보관용으로만 둔다. */
  readonly inputTputPerGpu?: Decimal
  readonly outputTputPerGpu?: Decimal
  readonly runUrl?: string
}

/** 곡선을 구성하는 조건이다. 조건이 하나라도 다르면, 같은 곡선으로 묶지 않는다(2C 결정 K12). */
export interface BenchmarkGroupKey {
  readonly model: string
  readonly hardwareId: string
  readonly framework: string
  readonly precision: string
  readonly specDecoding: string
  readonly disaggregated: boolean
  readonly benchmarkType: 'fixed' | 'agentx'
  readonly isl: number | null
  readonly osl: number | null
  readonly date: string
}

export interface BenchmarkPoint {
  readonly interactivity: Decimal
  readonly throughput: Decimal
  readonly concurrency: number
  readonly runUrl?: string
}

export interface BenchmarkGroup {
  /** 그룹 키의 정규 문자열이다. 곡선과 시나리오 입력이 정규 문자열로 곡선을 참조한다. */
  readonly id: string
  readonly key: BenchmarkGroupKey
  /** 입력 순서의 측정점이다. 곡선 선택은 selectBenchmarkCurve가 수행한다. */
  readonly points: readonly BenchmarkPoint[]
}

export type BenchmarkExclusionReason = 'MISSING_MEAN_INTERACTIVITY' | 'NON_POSITIVE_VALUE'

export interface ExcludedBenchmarkRow {
  readonly row: BenchmarkRow
  readonly reason: BenchmarkExclusionReason
}

export interface GroupedBenchmarks {
  readonly groups: readonly BenchmarkGroup[]
  readonly excluded: readonly ExcludedBenchmarkRow[]
}

/**
 * 측정 행을 곡선 조건별로 묶는다. 평균 응답 속도가 없는 행과 처리량·응답 속도가 0 이하인 행은 사유와 함께
 * 제외한다(H3). 그룹 순서는 처음 나타난 순서다.
 */
export function groupBenchmarkRows(rows: readonly BenchmarkRow[]): GroupedBenchmarks {
  const groups = new Map<string, { key: BenchmarkGroupKey; points: BenchmarkPoint[] }>()
  const excluded: ExcludedBenchmarkRow[] = []
  for (const row of rows) {
    const interactivity = row.meanInteractivity
    if (interactivity === undefined) {
      excluded.push(Object.freeze({ row, reason: 'MISSING_MEAN_INTERACTIVITY' }))
      continue
    }
    if (!interactivity.isPositive() || !row.tputPerGpu.isPositive()) {
      excluded.push(Object.freeze({ row, reason: 'NON_POSITIVE_VALUE' }))
      continue
    }
    const key = groupKeyOf(row)
    const id = benchmarkGroupId(key)
    const group = groups.get(id) ?? { key, points: [] }
    group.points.push(
      Object.freeze({
        interactivity,
        throughput: row.tputPerGpu,
        concurrency: row.concurrency,
        ...(row.runUrl === undefined ? {} : { runUrl: row.runUrl }),
      }),
    )
    groups.set(id, group)
  }
  return Object.freeze({
    groups: Object.freeze(
      [...groups.entries()].map(([id, { key, points }]) =>
        Object.freeze({ id, key, points: Object.freeze(points) }),
      ),
    ),
    excluded: Object.freeze(excluded),
  })
}

/** 그룹 키의 정규 문자열이다. 필드 순서를 고정한 JSON 배열이다. */
export function benchmarkGroupId(key: BenchmarkGroupKey): string {
  return JSON.stringify([
    key.model,
    key.hardwareId,
    key.framework,
    key.precision,
    key.specDecoding,
    key.disaggregated,
    key.benchmarkType,
    key.isl,
    key.osl,
    key.date,
  ])
}

function groupKeyOf(row: BenchmarkRow): BenchmarkGroupKey {
  return Object.freeze({
    model: row.model,
    hardwareId: normalizeHardwareKey(row.hardware),
    framework: row.framework,
    precision: row.precision,
    specDecoding: row.specDecoding,
    disaggregated: row.disaggregated,
    benchmarkType: row.benchmarkType,
    isl: row.isl,
    osl: row.osl,
    date: row.date,
  })
}
