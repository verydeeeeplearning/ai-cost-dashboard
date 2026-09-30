import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type {
  SkippedSourceItem,
  SourceBenchmarkRow,
} from '@/application/platform/ports/source-connector'
import {
  groupBenchmarkRows,
  type BenchmarkGroupKey,
  type BenchmarkPoint,
} from '@/domain/platform/benchmarks/benchmark-group'
import {
  MAX_BENCHMARK_CURVE_POINTS,
  selectBenchmarkCurve,
} from '@/domain/platform/benchmarks/throughput-selection'

/** 곡선 선택 규칙의 식별자다. 규칙을 바꾸면 값을 바꾸고, 이전 후보와 구분한다. */
export const BENCHMARK_SELECTION_RULE = `pareto-frontier/max-${MAX_BENCHMARK_CURVE_POINTS}`
const MAX_LOGICAL_KEY_LENGTH = 200

export interface ThroughputPointPayload {
  /** 평균 사용자당 초당 토큰(mean_intvty)이다. */
  readonly interactivity: string
  /** 입력·출력을 합한 물리 GPU 1개의 초당 토큰(tput_per_gpu)이다. 월 환산과 가동률은 적용하지 않는다. */
  readonly throughput: string
  readonly concurrency: number
  /** 곡선의 대표 실행과 다른 경우에만 기록한다. */
  readonly runUrl?: string
}

/** throughput 후보의 원문이다(payloadVersion 1). 원본 측정값만 기록하고, 월 처리량은 선택할 때 계산한다. */
export interface ThroughputCandidatePayload extends BenchmarkGroupKey {
  readonly payloadVersion: 1
  readonly curveId: string
  readonly metrics: {
    readonly interactivity: 'mean_intvty'
    readonly throughput: 'tput_per_gpu'
    readonly unit: 'tokens_per_second_per_gpu'
  }
  readonly selectionRule: string
  readonly points: readonly ThroughputPointPayload[]
  /** 조건이 같은 원문 행 수다. */
  readonly sourceRowCount: number
  readonly dominatedCount: number
  readonly reducedCount: number
  readonly runUrl?: string
  readonly image?: string
}

export interface NormalizedThroughputCandidate {
  readonly logicalKey: string
  readonly payload: ThroughputCandidatePayload
  readonly issues: readonly CandidateIssue[]
  readonly rowLocation: string
}

export interface NormalizedBenchmarks {
  readonly candidates: readonly NormalizedThroughputCandidate[]
  readonly skipped: readonly SkippedSourceItem[]
}

/**
 * 공개 벤치마크의 측정 행을 곡선 후보로 정규화한다(UC27). 조건(모델, GPU, 프레임워크, 정밀도, 추측 디코딩, 분리
 * 구성, 입력·출력 길이, 측정일)이 같은 행을 곡선 1개로 묶고, 비지배점만 64개 이하로 기록한다. 동시 요청 수와 병렬
 * 구성은 곡선 안의 측정점이며, GPU 수로 처리량을 다시 나누지 않는다. 평균 응답 속도가 없는 행은 다른 지표로
 * 대체하지 않고 사유만 기록한다.
 */
export function normalizeBenchmarkRows(rows: readonly SourceBenchmarkRow[]): NormalizedBenchmarks {
  const grouped = groupBenchmarkRows(rows.map(({ row }) => row))
  const locationOf = new Map(rows.map((item) => [item.row, item.location]))
  const skipped: SkippedSourceItem[] = grouped.excluded.map(({ row, reason }) => ({
    location: locationOf.get(row) ?? '',
    code: reason,
  }))
  const members = new Map<string, SourceBenchmarkRow[]>()
  for (const item of rows) {
    const id = groupBenchmarkRows([item.row]).groups[0]?.id
    if (id !== undefined) members.set(id, [...(members.get(id) ?? []), item])
  }

  const candidates: NormalizedThroughputCandidate[] = []
  for (const group of grouped.groups) {
    const logicalKey = `benchmark:${group.id}`
    const items = members.get(group.id) ?? []
    const first = items[0]?.location ?? group.id
    if (logicalKey.length > MAX_LOGICAL_KEY_LENGTH) {
      skipped.push({ location: first, code: 'LOGICAL_KEY_TOO_LONG' })
      continue
    }
    const rowLocation = items.length > 1 ? `${first} 외 ${items.length - 1}행` : first
    // 묶음의 측정점은 모두 양수이므로, 비지배점 곡선은 기존 곡선 규칙(createThroughputCurve)을 통과한다.
    const selected = selectBenchmarkCurve(group.points)
    candidates.push({
      logicalKey,
      rowLocation,
      issues:
        selected.points.length === 1
          ? [{ code: 'BENCHMARK_SINGLE_POINT', severity: 'warning', field: 'points' }]
          : [],
      payload: payloadOf(
        group.id,
        group.key,
        selected.points,
        group.points.length,
        selected.dominatedCount,
        selected.reducedCount,
        items,
      ),
    })
  }
  return { candidates, skipped }
}

function payloadOf(
  curveId: string,
  key: BenchmarkGroupKey,
  points: readonly BenchmarkPoint[],
  sourceRowCount: number,
  dominatedCount: number,
  reducedCount: number,
  items: readonly SourceBenchmarkRow[],
): ThroughputCandidatePayload {
  const runUrl = mostCommon(points.flatMap(({ runUrl }) => (runUrl === undefined ? [] : [runUrl])))
  const images = new Set(items.flatMap(({ image }) => (image === undefined ? [] : [image])))
  const [image] = images.size === 1 ? [...images] : []
  return {
    payloadVersion: 1,
    curveId,
    ...key,
    metrics: {
      interactivity: 'mean_intvty',
      throughput: 'tput_per_gpu',
      unit: 'tokens_per_second_per_gpu',
    },
    selectionRule: BENCHMARK_SELECTION_RULE,
    points: points.map((point) => ({
      interactivity: point.interactivity.toString(),
      throughput: point.throughput.toString(),
      concurrency: point.concurrency,
      ...(point.runUrl === undefined || point.runUrl === runUrl ? {} : { runUrl: point.runUrl }),
    })),
    sourceRowCount,
    dominatedCount,
    reducedCount,
    ...(runUrl === undefined ? {} : { runUrl }),
    ...(image === undefined ? {} : { image }),
  }
}

/** 가장 많이 나타난 값이다. 같은 수이면 먼저 나타난 값이다. */
function mostCommon(values: readonly string[]): string | undefined {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: [string, number] | undefined
  for (const entry of counts) if (best === undefined || entry[1] > best[1]) best = entry
  return best?.[0]
}
