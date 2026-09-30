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
import type { ThroughputCurveValue } from '@/domain/platform/benchmarks/throughput-revision'
import {
  MAX_BENCHMARK_CURVE_POINTS,
  selectBenchmarkCurve,
} from '@/domain/platform/benchmarks/throughput-selection'

/** 곡선 선택 규칙의 식별자다. 규칙을 바꾸면 값을 바꾸고, 이전 후보와 구분한다. */
export const BENCHMARK_SELECTION_RULE = `pareto-frontier/max-${MAX_BENCHMARK_CURVE_POINTS}`
const MAX_LOGICAL_KEY_LENGTH = 200

/** throughput 후보의 원문이다(payloadVersion 1). 발행하면 원문 근거 ID를 더해 throughput 개정이 된다. */
export type ThroughputCandidatePayload = Omit<ThroughputCurveValue, 'evidenceIds'>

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
    // GPU당 측정값은 기본 하드웨어 키로 묶는다(2C-H). 원본 이름(예를 들어 b200_sxm과 b200)이 다른 행을 합쳤으면, 물리
    // 구성이 같은지 검토하도록 경고한다. 하드웨어 이름만으로 구성이 같다고 판단하지 않기 위해서다(Task 5.12).
    const variants = new Set(items.map(({ row }) => row.hardware.trim().toLowerCase()))
    const issues: CandidateIssue[] = [
      ...(selected.points.length === 1
        ? [{ code: 'BENCHMARK_SINGLE_POINT', severity: 'warning', field: 'points' } as const]
        : []),
      ...(variants.size > 1
        ? [{ code: 'HARDWARE_VARIANT_MIXED', severity: 'warning', field: 'hardware' } as const]
        : []),
    ]
    candidates.push({
      logicalKey,
      rowLocation,
      issues,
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
