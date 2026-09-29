import { InvalidArgumentError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createEvidence,
  evidenceInput,
  type Evidence,
  type EvidenceAssumption,
} from '@/domain/value-objects/evidence'
import { throughputAt, type ThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { HOURS_PER_MONTH, SECONDS_PER_HOUR } from '@/domain/value-objects/units'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'
import { sizeGpus } from './gpu-sizing'
import { monthlyThroughputOf } from './throughput'

/**
 * GPU 가격의 출처다. org_quote는 조직 견적, public_list는 공개 임대가, reference_estimate는 SemiAnalysis 참고
 * 추정가다. 참고 추정가는 사용자가 명시적으로 선택한 경우에만 입력한다(H4).
 */
export const GPU_PRICE_SOURCES = Object.freeze([
  'org_quote',
  'public_list',
  'reference_estimate',
] as const)
export type GpuPriceSource = (typeof GPU_PRICE_SOURCES)[number]

export interface HardwarePrice {
  readonly hourlyPerGpu: Decimal
  readonly source: GpuPriceSource
  readonly sourceRef?: string
}

/**
 * 하드웨어의 처리량 근거다. curve는 공개 벤치마크의 응답 속도별 GPU당 초당 토큰 곡선이고, estimate는 기준정보의
 * 추정 월 처리량(가동률 반영)이다. approximated는 업무 길이와 측정 길이가 달라 가장 가까운 시나리오를 사용했다는
 * 뜻이다(D2).
 */
export type HardwareMeasurement =
  | { readonly kind: 'curve'; readonly curve: ThroughputCurve; readonly approximated: boolean }
  | { readonly kind: 'estimate'; readonly tokensPerGpuPerMonth: Decimal }

export interface HardwareCandidate {
  readonly hardwareId: string
  /** 한 번에 임대하는 GPU 수다. */
  readonly gpusPerUnit: Decimal
  /** 가격이 없으면 GPU 수만 계산하고 비용은 '가격 입력 필요'로 표시한다. */
  readonly price?: HardwarePrice
  readonly measurement: HardwareMeasurement
}

export interface HardwareComparisonInput {
  readonly hardware: readonly HardwareCandidate[]
  /** 운영점(사용자당 초당 토큰)이다. 곡선에서 이 응답 속도의 처리량을 읽는다. */
  readonly operatingPoint: Decimal
  readonly monthlyTokens: Decimal
  readonly headroomFactor: Decimal
  /** 월 평균 가동률이다. 곡선의 초당 처리량을 월 처리량으로 바꿀 때 사용한다. */
  readonly utilization: Decimal
  /** GPU 비용 외의 월 운영 고정비다(예를 들어 인력, 소프트웨어). */
  readonly operatingCostPerMonth: Decimal
  readonly currency: string
}

export interface InteractivityRange {
  readonly min: Decimal
  readonly max: Decimal
}

/** 곡선의 측정점 하나를 지표 3개로 바꾼 값이다. 비용 지표는 가동률 100% 기준이며, 가격이 없으면 없다. */
export interface SeriesPoint {
  readonly interactivity: Decimal
  readonly throughputPerGpu: Decimal
  readonly costPerMillion?: Decimal
  readonly tokensPerDollar?: Decimal
}

export interface HardwareSeries {
  readonly points: readonly SeriesPoint[]
  readonly range: InteractivityRange
  /** 측정점 수, GPU 단가와 가격 출처, 근사 여부다. */
  readonly evidence: Evidence
}

interface SizedValue {
  /** 운영점의 GPU당 초당 처리량이다. 추정 처리량 대안은 없다. */
  readonly throughputPerGpu?: Decimal
  /** 운영점이 측정점 사이라서 선형 보간했으면 true다. */
  readonly interpolated: boolean
  readonly monthlyThroughputPerGpu: Decimal
  readonly requiredGpus: Decimal
  readonly provisionedGpus: Decimal
  /** 운영점 처리량, GPU당 월 처리량, GPU 수, GPU 임대 비용 순서의 근거다. 없는 단계는 생략한다. */
  readonly evidence: readonly Evidence[]
}

export type OperatingValue =
  | ({
      readonly status: 'calculated'
      readonly monthlyGpuCost: Decimal
      /** GPU 비용 + 운영 고정비다. */
      readonly monthlyTotal: Decimal
    } & SizedValue)
  | ({ readonly status: 'price_required' } & SizedValue)
  | { readonly status: 'out_of_range'; readonly range: InteractivityRange }

export interface HardwareResult {
  readonly hardwareId: string
  readonly approximated: boolean
  readonly priceSource?: GpuPriceSource
  /** 곡선이 있는 하드웨어만 있다. */
  readonly series?: HardwareSeries
  readonly operating: OperatingValue
}

/** 응답 속도 구간과 그 구간에서 1M 토큰당 비용이 가장 낮은 하드웨어다. 측정 하드웨어가 없으면 null이다. */
export interface EnvelopeSegment {
  readonly hardwareId: string | null
  readonly from: Decimal
  readonly to: Decimal
}

/** 최저 비용 하드웨어가 바뀌는 응답 속도다. */
export interface CostCrossing {
  readonly interactivity: Decimal
  readonly from: string
  readonly to: string
}

export interface HardwareComparisonResult {
  readonly hardware: readonly HardwareResult[]
  readonly envelope: readonly EnvelopeSegment[]
  readonly crossings: readonly CostCrossing[]
}

const MILLION = Decimal.fromInteger(1_000_000)

/**
 * 하드웨어별 곡선을 지표로 바꾸고, 운영점에서 필요 GPU 수와 월 비용을 계산하며, 응답 속도 구간별 최저 비용
 * 하드웨어를 찾는다. 운영점 값은 측정 범위 안에서만 계산하고(선형 보간), 범위 밖이면 계산하지 않는다. GPU 수는
 * 기존 GPU 산정(sizeGpus)과 월 처리량 환산(monthlyThroughputOf)을 사용한다. 월 비용은 GPU 수 × 시간당 단가 ×
 * 730시간 + 운영 고정비이며, 같은 조건에서 자체 운영 월 비용 계산(calculateSelfHostCost)과 같은 값이다. 비교
 * 대상은 배포 대안이 아닌 하드웨어이므로 대안 엔티티를 만들지 않고, 일치 여부는 시험으로 확인한다.
 */
export function compareHardware(input: HardwareComparisonInput): HardwareComparisonResult {
  const hardware = input.hardware.map((candidate) => hardwareResultOf(candidate, input))
  const envelope = costEnvelopeOf(input.hardware)
  return Object.freeze({
    hardware: Object.freeze(hardware),
    envelope,
    crossings: crossingsOf(envelope),
  })
}

function hardwareResultOf(
  candidate: HardwareCandidate,
  input: HardwareComparisonInput,
): HardwareResult {
  const { measurement, price } = candidate
  const series =
    measurement.kind === 'curve'
      ? seriesOf(measurement.curve, measurement.approximated, price, input.currency)
      : undefined
  return Object.freeze({
    hardwareId: candidate.hardwareId,
    approximated: measurement.kind === 'curve' && measurement.approximated,
    ...(price === undefined ? {} : { priceSource: price.source }),
    ...(series === undefined ? {} : { series }),
    operating: operatingValueOf(candidate, input),
  })
}

function seriesOf(
  curve: ThroughputCurve,
  approximated: boolean,
  price: HardwarePrice | undefined,
  currency: string,
): HardwareSeries {
  return Object.freeze({
    points: Object.freeze(
      curve.points.map(({ interactivity, throughput }) =>
        Object.freeze({
          interactivity,
          throughputPerGpu: throughput,
          ...(price === undefined
            ? {}
            : {
                costPerMillion: price.hourlyPerGpu
                  .times(MILLION)
                  .dividedBy(throughput.times(SECONDS_PER_HOUR)),
                tokensPerDollar: throughput.times(SECONDS_PER_HOUR).dividedBy(price.hourlyPerGpu),
              }),
        }),
      ),
    ),
    range: rangeOf(curve),
    evidence: createEvidence(
      FORMULA_IDS.hardwareCurveMetrics,
      [
        evidenceInput('measuredPoints', Decimal.fromInteger(curve.points.length), 'points'),
        priceInput(price, currency),
      ],
      [
        { code: ASSUMPTION_CODES.secondsPerHour, value: SECONDS_PER_HOUR.toString() },
        lengthMatchOf(approximated),
        ...priceSourceOf(price),
      ],
    ),
  })
}

function rangeOf(curve: ThroughputCurve): InteractivityRange {
  const first = curve.points[0]
  const last = curve.points.at(-1)
  if (first === undefined || last === undefined) {
    throw new InvalidArgumentError('처리량 곡선에는 측정점이 1개 이상 필요하다.')
  }
  return Object.freeze({ min: first.interactivity, max: last.interactivity })
}

function priceInput(price: HardwarePrice | undefined, currency: string) {
  return evidenceInput(
    'pricePerGpu',
    price?.hourlyPerGpu ?? null,
    `${currency}/GPU-hour`,
    price?.sourceRef,
  )
}

function priceSourceOf(price: HardwarePrice | undefined): EvidenceAssumption[] {
  return price === undefined ? [] : [{ code: ASSUMPTION_CODES.priceSource, value: price.source }]
}

function lengthMatchOf(approximated: boolean): EvidenceAssumption {
  return { code: ASSUMPTION_CODES.lengthMatch, value: approximated ? 'nearest_scenario' : 'exact' }
}

/**
 * 운영점 처리량의 근거다. 운영점이 측정점과 같으면 그 측정점을, 측정점 사이이면 운영점 양쪽의 측정점과 선형 보간 값을
 * 기록한다. 운영점은 곡선 범위 안에 있어야 한다.
 */
function operatingThroughputEvidence(
  curve: ThroughputCurve,
  point: Decimal,
  throughput: Decimal,
  approximated: boolean,
): Evidence {
  const upperIndex = curve.points.findIndex(
    ({ interactivity }) => interactivity.compare(point) >= 0,
  )
  const upper = curve.points[upperIndex]
  const lower = curve.points[upperIndex - 1]
  const exact = upper !== undefined && upper.interactivity.compare(point) === 0
  return createEvidence(
    FORMULA_IDS.hardwareOperatingThroughput,
    [
      evidenceInput('responseSpeed', point, 'tokens/s/user'),
      ...(exact || lower === undefined || upper === undefined
        ? []
        : [
            evidenceInput('lowerInteractivity', lower.interactivity, 'tokens/s/user'),
            evidenceInput('lowerTokensPerSecondPerGpu', lower.throughput, 'tokens/s'),
            evidenceInput('upperInteractivity', upper.interactivity, 'tokens/s/user'),
            evidenceInput('upperTokensPerSecondPerGpu', upper.throughput, 'tokens/s'),
          ]),
      evidenceInput('tokensPerSecondPerGpu', throughput, 'tokens/s'),
    ],
    [
      { code: ASSUMPTION_CODES.throughputSource, value: 'measured' },
      { code: ASSUMPTION_CODES.interpolation, value: exact ? 'measured_point' : 'linear' },
      lengthMatchOf(approximated),
    ],
  )
}

function operatingValueOf(
  candidate: HardwareCandidate,
  input: HardwareComparisonInput,
): OperatingValue {
  const { measurement, price } = candidate
  let throughputPerGpu: Decimal | undefined
  let interpolated = false
  let monthlyThroughputPerGpu: Decimal
  const evidence: Evidence[] = []
  if (measurement.kind === 'curve') {
    const range = rangeOf(measurement.curve)
    const point = input.operatingPoint
    const value =
      point.compare(range.min) < 0 || point.compare(range.max) > 0
        ? undefined
        : throughputAt(measurement.curve, point)
    if (value === undefined) {
      return Object.freeze({ status: 'out_of_range', range })
    }
    throughputPerGpu = value
    interpolated = !measurement.curve.points.some(
      ({ interactivity }) => interactivity.compare(point) === 0,
    )
    const monthly = monthlyThroughputOf({
      tokensPerSecondPerGpu: value,
      utilization: input.utilization,
    })
    monthlyThroughputPerGpu = monthly.tokensPerGpuPerMonth
    evidence.push(
      operatingThroughputEvidence(measurement.curve, point, value, measurement.approximated),
      monthly.evidence,
    )
  } else {
    monthlyThroughputPerGpu = measurement.tokensPerGpuPerMonth
  }
  const sizing = sizeGpus({
    loads: [{ key: candidate.hardwareId, monthlyTokens: input.monthlyTokens }],
    capacity: {
      headroomFactor: input.headroomFactor,
      gpusPerUnit: candidate.gpusPerUnit,
      throughput: {
        tokensPerGpuPerMonth: monthlyThroughputPerGpu,
        source: measurement.kind === 'curve' ? 'measured' : 'estimated',
      },
    },
  })
  if (sizing.status !== 'calculated') {
    throw new InvalidArgumentError(`GPU 수를 산정하지 못했다: ${candidate.hardwareId}`)
  }
  evidence.push(sizing.evidence)
  const sized = (items: readonly Evidence[]): SizedValue => ({
    ...(throughputPerGpu === undefined ? {} : { throughputPerGpu }),
    interpolated,
    monthlyThroughputPerGpu,
    requiredGpus: sizing.requiredGpus,
    provisionedGpus: sizing.provisionedGpus,
    evidence: Object.freeze(items),
  })
  if (price === undefined) {
    return Object.freeze({ status: 'price_required', ...sized(evidence) })
  }
  const monthlyGpuCost = sizing.provisionedGpus.times(price.hourlyPerGpu).times(HOURS_PER_MONTH)
  const rent = createEvidence(
    FORMULA_IDS.gpuRent,
    [
      evidenceInput('provisionedGpus', sizing.provisionedGpus, 'GPUs'),
      priceInput(price, input.currency),
      evidenceInput('months', Decimal.ONE, 'months'),
    ],
    [
      { code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() },
      ...priceSourceOf(price),
    ],
  )
  return Object.freeze({
    status: 'calculated',
    ...sized([...evidence, rent]),
    monthlyGpuCost,
    monthlyTotal: monthlyGpuCost.plus(input.operatingCostPerMonth),
  })
}

interface PricedCurve {
  readonly hardwareId: string
  readonly curve: ThroughputCurve
  readonly range: InteractivityRange
  readonly hourly: Decimal
}

/**
 * 응답 속도 구간별 최저 비용 하드웨어다. 1M 토큰당 비용이 가장 낮은 하드웨어는 가격 대비 처리량(처리량 ÷ 시간당
 * 가격)이 가장 큰 하드웨어다. 모든 측정점과 곡선의 교차점을 경계로 구간을 나누고, 구간 중간의 값으로 최저 비용
 * 하드웨어를 정한다. 값이 같으면 입력 순서가 앞선 하드웨어다. 가격이 없는 하드웨어는 제외한다.
 */
function costEnvelopeOf(candidates: readonly HardwareCandidate[]): readonly EnvelopeSegment[] {
  const curves: PricedCurve[] = candidates.flatMap((candidate) =>
    candidate.measurement.kind === 'curve' && candidate.price !== undefined
      ? [
          {
            hardwareId: candidate.hardwareId,
            curve: candidate.measurement.curve,
            range: rangeOf(candidate.measurement.curve),
            hourly: candidate.price.hourlyPerGpu,
          },
        ]
      : [],
  )
  const breakpoints = uniqueSorted(
    curves.flatMap(({ curve }) => curve.points.map(({ interactivity }) => interactivity)),
  )
  const segments: EnvelopeSegment[] = []
  for (let index = 0; index < breakpoints.length - 1; index += 1) {
    const from = breakpoints[index] as Decimal
    const to = breakpoints[index + 1] as Decimal
    const active = curves.filter(
      ({ range }) => range.min.compare(from) <= 0 && range.max.compare(to) >= 0,
    )
    const cuts = uniqueSorted([from, to, ...intersectionsIn(active, from, to)])
    for (let cut = 0; cut < cuts.length - 1; cut += 1) {
      const left = cuts[cut] as Decimal
      const right = cuts[cut + 1] as Decimal
      pushSegment(
        segments,
        bestAt(active, left.plus(right).dividedBy(Decimal.fromInteger(2))),
        left,
        right,
      )
    }
  }
  return Object.freeze(segments.map((segment) => Object.freeze(segment)))
}

/** 가격 대비 처리량이다. 곡선 범위 안의 응답 속도에서만 호출한다. */
function valueAt(curve: PricedCurve, interactivity: Decimal): Decimal {
  const throughput = throughputAt(curve.curve, interactivity)
  if (throughput === undefined) {
    throw new InvalidArgumentError(`곡선 범위 밖의 응답 속도다: ${interactivity}`)
  }
  return throughput.dividedBy(curve.hourly)
}

/** 구간 안에서 두 곡선의 가격 대비 처리량이 같아지는 응답 속도다. 구간 안에서 두 곡선은 모두 직선이다. */
function intersectionsIn(active: readonly PricedCurve[], from: Decimal, to: Decimal): Decimal[] {
  const found: Decimal[] = []
  for (let first = 0; first < active.length; first += 1) {
    for (let second = first + 1; second < active.length; second += 1) {
      const a = active[first] as PricedCurve
      const b = active[second] as PricedCurve
      const start = valueAt(a, from).minus(valueAt(b, from))
      const end = valueAt(a, to).minus(valueAt(b, to))
      if (start.isZero() || end.isZero() || start.isNegative() === end.isNegative()) {
        continue
      }
      const share = start.dividedBy(start.minus(end))
      found.push(from.plus(to.minus(from).times(share)))
    }
  }
  return found
}

function bestAt(active: readonly PricedCurve[], interactivity: Decimal): string | null {
  let best: { hardwareId: string; value: Decimal } | undefined
  for (const curve of active) {
    const value = valueAt(curve, interactivity)
    if (best === undefined || value.compare(best.value) > 0) {
      best = { hardwareId: curve.hardwareId, value }
    }
  }
  return best?.hardwareId ?? null
}

function pushSegment(
  segments: EnvelopeSegment[],
  hardwareId: string | null,
  from: Decimal,
  to: Decimal,
): void {
  const last = segments.at(-1)
  if (last !== undefined && last.hardwareId === hardwareId && last.to.compare(from) === 0) {
    segments[segments.length - 1] = { hardwareId, from: last.from, to }
    return
  }
  segments.push({ hardwareId, from, to })
}

function crossingsOf(envelope: readonly EnvelopeSegment[]): readonly CostCrossing[] {
  const crossings: CostCrossing[] = []
  for (let index = 1; index < envelope.length; index += 1) {
    const previous = envelope[index - 1] as EnvelopeSegment
    const current = envelope[index] as EnvelopeSegment
    if (
      previous.hardwareId !== null &&
      current.hardwareId !== null &&
      previous.hardwareId !== current.hardwareId
    ) {
      crossings.push(
        Object.freeze({
          interactivity: current.from,
          from: previous.hardwareId,
          to: current.hardwareId,
        }),
      )
    }
  }
  return Object.freeze(crossings)
}

function uniqueSorted(values: readonly Decimal[]): Decimal[] {
  const sorted = values.toSorted((left, right) => left.compare(right))
  return sorted.filter(
    (value, index) => index === 0 || value.compare(sorted[index - 1] as Decimal) !== 0,
  )
}
