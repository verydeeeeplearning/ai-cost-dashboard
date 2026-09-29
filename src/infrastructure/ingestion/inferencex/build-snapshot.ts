import { contentHash } from '@/application/platform/catalog/content-hash'
import type { Hasher } from '@/application/ports/hasher'
import {
  groupBenchmarkRows,
  type BenchmarkPoint,
  type BenchmarkRow,
} from '@/domain/platform/benchmarks/benchmark-group'
import { selectBenchmarkCurve } from '@/domain/platform/benchmarks/throughput-selection'
import { Decimal } from '@/domain/value-objects/decimal'
import { normalizeHardwareKey } from '@/domain/value-objects/gpu-hardware'
import type { BenchmarkSnapshotDocument } from '@/infrastructure/reference-data/benchmark-snapshot-schema'
import type {
  InferenceXBenchmarkRow,
  InferenceXGpuSpecs,
  InferenceXOptions,
  InferenceXResponse,
} from './connector'

export type { BenchmarkSnapshotDocument }

/** 출처 표시 이름이다(SC11). */
export const INFERENCEX_SOURCE_NAME = 'SemiAnalysis InferenceX™'
/** 측정값을 기록하는 소수 자릿수다. 원문은 부동소수이며, 6자리 아래는 측정 오차보다 작다. */
const RECORDED_DIGITS = 6
/** GPU 72개 구성(NVL72)은 컴퓨트 트레이 1개(GPU 4개)를 가장 작은 임대 단위로 본다. */
const RACK_TRAY_GPUS = 4

export interface SnapshotModelInput {
  /** InferenceX 모델 키다. 같은 표시 이름에 묶인 다른 키의 행은 제외한다. */
  readonly key: string
  readonly displayName: string
  readonly response: InferenceXResponse<readonly InferenceXBenchmarkRow[]>
}

export interface BuildSnapshotInput {
  /** 조회일(YYYY-MM-DD)이다. 스냅숏 ID에 사용한다. */
  readonly retrievedAt: string
  readonly options: InferenceXResponse<InferenceXOptions>
  readonly gpuSpecs: InferenceXResponse<InferenceXGpuSpecs>
  readonly models: readonly SnapshotModelInput[]
}

type HardwareDocument = BenchmarkSnapshotDocument['hardware'][number]
type CurveDocument = BenchmarkSnapshotDocument['curves'][number]
type PointDocument = CurveDocument['points'][number]

/**
 * InferenceX 응답으로 번들 스냅숏 문서를 만든다. 고정 길이 시나리오(single_turn)의 행만 곡선 조건별로 묶고, 조건마다
 * 비지배점만 기록한다. AgentX 행, 다른 모델 키의 행, GPU 사양에 없는 하드웨어의 행은 사유와 함께 제외한다. 같은
 * 입력은 같은 문서와 같은 내용 해시를 만든다.
 */
export async function buildBenchmarkSnapshot(
  input: BuildSnapshotInput,
  hasher: Hasher,
): Promise<BenchmarkSnapshotDocument> {
  const hardware = hardwareOf(input.options.data, input.gpuSpecs.data)
  const order = new Map(hardware.map(({ id }, index) => [id, index]))
  const curves: CurveDocument[] = []
  const excluded: BenchmarkSnapshotDocument['excluded'][number][] = []
  for (const model of input.models) {
    const result = curvesOf(model, order)
    curves.push(...result.curves)
    excluded.push(...result.excluded)
  }
  curves.sort((left, right) => compareCurves(left, right, order))
  const body: Omit<BenchmarkSnapshotDocument, 'contentHash'> = {
    schemaVersion: 1,
    snapshotId: `inferencex-${input.retrievedAt}`,
    source: {
      name: INFERENCEX_SOURCE_NAME,
      apiBaseUrl: baseUrlOf(input.options.request.url),
      apiVersion: input.options.request.apiVersion,
      retrievedAt: input.retrievedAt,
      requests: [
        requestOf(input.options.request),
        requestOf(input.gpuSpecs.request),
        ...input.models.map(({ response }) => ({
          ...requestOf(response.request),
          rows: response.data.length,
        })),
      ],
    },
    models: input.models.map(({ key, displayName }) => ({ key, displayName })),
    hardware,
    scenarios: input.options.data.sequences.map((sequence) => ({
      id: sequence.key,
      benchmarkType: sequence.kind === 'fixed-seq' ? ('fixed' as const) : ('agentx' as const),
      isl: sequence.isl,
      osl: sequence.osl,
      active: sequence.deprecated !== true,
    })),
    curves,
    excluded,
  }
  const hash = await contentHash(body, hasher)
  const { schemaVersion, snapshotId, ...rest } = body
  return { schemaVersion, snapshotId, contentHash: hash, ...rest }
}

/** GPU 사양 응답의 NVIDIA·AMD 칩을 하드웨어 목록으로 바꾼다. 이름과 비용 추정은 선택지 응답에서 가져온다. */
function hardwareOf(options: InferenceXOptions, specs: InferenceXGpuSpecs): HardwareDocument[] {
  return specs.chips.flatMap((chip) => {
    const vendor = chip.vendor.toLowerCase()
    if (vendor !== 'nvidia' && vendor !== 'amd') return []
    const id = normalizeHardwareKey(chip.key.split('-')[0] ?? chip.key)
    const option = options.hardware.find(({ key }) => normalizeHardwareKey(key) === id)
    const cost = option?.costPerHour
    const smallest = chip.scaleUpWorldSize > 8 ? RACK_TRAY_GPUS : 1
    return [
      {
        id,
        vendor,
        name: option?.label ?? chip.label,
        memoryGb: decimalOf(chip.memoryGB),
        rentalUnits: [String(smallest), String(chip.scaleUpWorldSize)],
        ...(cost === undefined
          ? {}
          : { referenceCostPerHour: { owning: decimalOf(cost.h), rental: decimalOf(cost.r) } }),
      },
    ]
  })
}

function curvesOf(
  model: SnapshotModelInput,
  order: ReadonlyMap<string, number>,
): { curves: CurveDocument[]; excluded: BenchmarkSnapshotDocument['excluded'][number][] } {
  const counts = new Map<string, number>()
  const exclude = (reason: string) => counts.set(reason, (counts.get(reason) ?? 0) + 1)
  const rows: BenchmarkRow[] = []
  const images = new Map<string, Set<string>>()
  for (const raw of model.response.data) {
    const reason = exclusionOf(raw, model.key, order)
    if (reason !== undefined) {
      exclude(reason)
      continue
    }
    const row = rowOf(raw)
    rows.push(row)
    if (typeof raw.image === 'string' && raw.image.length > 0) {
      const id = groupIdOf(row)
      images.set(id, (images.get(id) ?? new Set()).add(raw.image))
    }
  }
  const grouped = groupBenchmarkRows(rows)
  for (const { reason } of grouped.excluded) exclude(reason)
  const curves = grouped.groups.map((group): CurveDocument => {
    const selected = selectBenchmarkCurve(group.points)
    const runUrl = mostCommon(
      selected.points.flatMap(({ runUrl }) => (runUrl === undefined ? [] : [runUrl])),
    )
    const [image, ...otherImages] = [...(images.get(group.id) ?? [])]
    return {
      id: group.id,
      ...group.key,
      ...(image === undefined || otherImages.length > 0 ? {} : { image }),
      ...(runUrl === undefined ? {} : { runUrl }),
      dominatedCount: selected.dominatedCount,
      reducedCount: selected.reducedCount,
      points: selected.points.map((point) => pointOf(point, runUrl)),
    }
  })
  return {
    curves,
    excluded: [...counts]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([reason, count]) => ({ model: model.key, reason, count })),
  }
}

function exclusionOf(
  raw: InferenceXBenchmarkRow,
  key: string,
  order: ReadonlyMap<string, number>,
): string | undefined {
  if (raw.model !== key) return 'OTHER_MODEL_KEY'
  if (raw.benchmark_type !== 'single_turn') return 'AGENTIC_SCENARIO'
  if (!order.has(normalizeHardwareKey(raw.hardware))) return 'UNKNOWN_HARDWARE'
  if (raw.isl === null || raw.osl === null) return 'MISSING_SEQUENCE_LENGTH'
  if (raw.metrics.tput_per_gpu === undefined) return 'MISSING_THROUGHPUT'
  return undefined
}

function rowOf(raw: InferenceXBenchmarkRow): BenchmarkRow {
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
    tputPerGpu: Decimal.parse(decimalOf(throughput ?? 0)),
    ...(interactivity === undefined
      ? {}
      : { meanInteractivity: Decimal.parse(decimalOf(interactivity)) }),
    ...(typeof raw.run_url === 'string' && raw.run_url.startsWith('https://')
      ? { runUrl: raw.run_url }
      : {}),
  }
}

/** 도메인 그룹 ID와 같은 규칙의 ID다. 행의 서빙 이미지를 곡선에 연결할 때 사용한다. */
function groupIdOf(row: BenchmarkRow): string {
  return JSON.stringify([
    row.model,
    normalizeHardwareKey(row.hardware),
    row.framework,
    row.precision,
    row.specDecoding,
    row.disaggregated,
    row.benchmarkType,
    row.isl,
    row.osl,
    row.date,
  ])
}

function pointOf(point: BenchmarkPoint, curveRunUrl: string | undefined): PointDocument {
  const values: [string, string, number] = [
    point.interactivity.toString(),
    point.throughput.toString(),
    point.concurrency,
  ]
  return point.runUrl === undefined || point.runUrl === curveRunUrl
    ? values
    : [...values, point.runUrl]
}

function compareCurves(
  left: CurveDocument,
  right: CurveDocument,
  order: ReadonlyMap<string, number>,
): number {
  return (
    left.model.localeCompare(right.model) ||
    (order.get(left.hardwareId) ?? 0) - (order.get(right.hardwareId) ?? 0) ||
    left.precision.localeCompare(right.precision) ||
    left.framework.localeCompare(right.framework) ||
    left.specDecoding.localeCompare(right.specDecoding) ||
    Number(left.disaggregated) - Number(right.disaggregated) ||
    (left.isl ?? 0) - (right.isl ?? 0) ||
    (left.osl ?? 0) - (right.osl ?? 0) ||
    left.date.localeCompare(right.date)
  )
}

function mostCommon(values: readonly string[]): string | undefined {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: [string, number] | undefined
  for (const entry of counts) {
    if (best === undefined || entry[1] > best[1]) best = entry
  }
  return best?.[0]
}

function requestOf(request: InferenceXResponse<unknown>['request']) {
  return { url: request.url, bytes: request.bytes, retrievedAt: request.retrievedAt }
}

/** 요청 주소에서 API 기본 주소(예를 들어 https://…/api/v1)를 구한다. */
function baseUrlOf(url: string): string {
  return url.replace(/\/views\/options$/, '')
}

/** 부동소수를 소수 6자리 이하의 10진 문자열로 바꾼다. 끝의 0은 제거한다. */
function decimalOf(value: number): string {
  const fixed = value.toFixed(RECORDED_DIGITS)
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed
}
