import {
  validateGpuCapacity,
  workloadCurveOf,
  type GpuCapacity,
  type GpuThroughput,
  type MeasuredCapacity,
  type ThroughputScaling,
  type WorkloadCurve,
} from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { requireIdentifier, requireNonNegative } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createEvidence,
  evidenceInput,
  type Evidence,
  type EvidenceAssumption,
} from '@/domain/value-objects/evidence'
import type { ResponseTarget } from '@/domain/value-objects/response-target'
import {
  throughputAt,
  throughputWithinRange,
  type ThroughputCurve,
} from '@/domain/value-objects/throughput-curve'
import { HOURS_PER_MONTH, SECONDS_PER_HOUR } from '@/domain/value-objects/units'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'
import { monthlyThroughputOf } from './throughput'

/** GPU로 처리하는 업무 하나의 월 토큰과 응답 속도 목표다. */
export interface GpuLoad {
  /** 부하를 구분하는 키다. 예를 들어 업무 ID이며, 근거 입력 이름에 붙인다. */
  readonly key: string
  readonly monthlyTokens: Decimal
  /** 응답 속도 목표다. 없으면 대안의 기본 처리량을 사용한다. */
  readonly responseTarget?: ResponseTarget
}

export interface GpuSizingInput {
  readonly loads: readonly GpuLoad[]
  readonly capacity: GpuCapacity
}

export interface CalculatedGpuSizing {
  readonly status: 'calculated'
  /** 올림 전 GPU 수다. */
  readonly exactGpus: Decimal
  readonly requiredGpus: Decimal
  /** 임대 또는 구매 단위의 개수다. */
  readonly units: Decimal
  /** 단위 크기로 올림한 GPU 수다. 비용은 이 수로 계산한다. */
  readonly provisionedGpus: Decimal
  readonly evidence: Evidence
}

export interface UnknownGpuSizing {
  readonly status: 'unknown'
  readonly reasonCode: string
  readonly missingFields: readonly string[]
  readonly evidence: Evidence
}

export type GpuSizing = CalculatedGpuSizing | UnknownGpuSizing

/** 같은 처리량을 사용하는 부하의 합계다. 부하는 월 토큰 × 여유율이다. */
interface LoadGroup {
  readonly load: Decimal
  readonly throughput: Decimal
}

/** 업무별 부하와 그 부하에 적용하는 GPU당 월 처리량이다. 목표 응답 속도가 측정 범위 밖이면 처리량이 없다. */
interface ResolvedLoad {
  readonly load: GpuLoad
  readonly throughput: Decimal | undefined
}

/** 처리량을 정한 부하다. */
interface SupportedLoad {
  readonly load: GpuLoad
  readonly throughput: Decimal
}

/**
 * 업무별 측정 곡선으로 정한 부하의 운영점과 처리량이다. 곡선이 없으면, 운영점도 없고, 운영점이 측정 범위 밖이면,
 * 처리량이 없다.
 */
interface CurveLoad {
  readonly load: GpuLoad
  readonly curve?: WorkloadCurve
  readonly operatingPoint?: Decimal
  readonly tokensPerSecond?: Decimal
  /** 가동률로 환산하고, 1토큰 미만을 버린 GPU당 월 처리량이다. */
  readonly throughput?: Decimal
}

/** 10^12다. 소수점 이하 12자리 값을 정수로 바꿔 곱셈과 나눗셈을 반올림 없이 계산한다. */
const EXACT_SCALE = Decimal.fromInteger(10n ** 12n)

/** 1토큰 단위 반올림에 더하는 값이다. */
const HALF = Decimal.parse('0.5')

/**
 * 필요 GPU 수를 산정한다. 필요 GPU 수 = 올림(Σ 업무별 월 토큰 × 여유율 ÷ 업무에 적용하는 GPU당 월 처리량)이고,
 * 단위 크기의 배수로 다시 올림한다. 업무에 적용하는 처리량은 응답 속도 목표가 있고 처리량 곡선이 있으면
 * 목표 응답 속도의 처리량이고, 그렇지 않으면 대안의 기본 처리량이다. 곡선이 없어 응답 속도를 반영하지 못하면
 * 근거에 '응답 속도 미확인'을 기록한다. 업무별 측정 곡선이 있는 하드웨어 대안은 업무마다 자기 곡선의 처리량을
 * 사용한다(sizeByWorkloadCurves). 필요 GPU 수는 모든 부하를 처리할 수 있는 최소 정수이며, 수요가 있으면
 * 1개 이상이다. 처리량 근거가 없거나 목표 응답 속도가 측정 범위를 벗어나면 GPU 수를 추정하지 않고 미산정으로
 * 반환한다. 다만 월 수요가 0이면 처리량과 관계없이 GPU가 필요하지 않으므로 0개로 산정한다.
 */
export function sizeGpus(input: GpuSizingInput): GpuSizing {
  validateLoads(input.loads)
  validateGpuCapacity(input.capacity)
  const { throughput, measured } = input.capacity
  if (measured !== undefined) {
    return sizeByWorkloadCurves(input, measured)
  }
  const hasTargets = input.loads.some(({ responseTarget }) => responseTarget !== undefined)
  return throughput?.curve !== undefined && hasTargets
    ? sizeByResponseSpeed(input, throughput, throughput.curve)
    : sizeByFlatThroughput(input, hasTargets)
}

/** 모든 부하에 대안의 기본 처리량을 적용한다. 응답 속도 목표가 있으면 반영하지 못했음을 근거에 기록한다. */
function sizeByFlatThroughput(input: GpuSizingInput, hasTargets: boolean): GpuSizing {
  const { headroomFactor, gpusPerUnit, throughput } = input.capacity
  const monthlyTokens = totalOf(input.loads)
  const assumptions: EvidenceAssumption[] = [
    ...(throughput === undefined
      ? []
      : [{ code: ASSUMPTION_CODES.throughputSource, value: throughput.source }]),
    ...(hasTargets ? [{ code: ASSUMPTION_CODES.responseSpeed, value: 'unconfirmed' }] : []),
  ]
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizing,
    [
      evidenceInput('monthlyTokens', monthlyTokens, 'tokens/month'),
      headroomInput(input.capacity),
      evidenceInput(
        'throughputPerGpu',
        throughput?.tokensPerGpuPerMonth ?? null,
        'tokens/GPU-month',
        throughput?.sourceRef,
      ),
      ...scalingInputs(throughput?.scaling),
      unitInput(input.capacity),
    ],
    assumptions,
  )
  if (monthlyTokens.isZero()) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence)
  }
  if (throughput === undefined) {
    return unknownSizing(REASON_CODES.missingThroughput, ['throughputPerGpu'], evidence)
  }
  return sizeGroups(
    [{ load: monthlyTokens.times(headroomFactor), throughput: throughput.tokensPerGpuPerMonth }],
    gpusPerUnit,
    evidence,
  )
}

/**
 * 응답 속도 목표가 있는 부하에는 곡선에서 목표 응답 속도의 처리량을 적용하고, 목표가 없는 부하에는 기본 처리량을
 * 적용한다. 근거에는 업무별 월 토큰, 목표 응답 속도, 적용한 처리량을 기록한다. 처리량을 가동률로 환산했으면
 * 업무마다 적용한 처리량의 환산 전 값을 함께 기록하므로, 근거 값으로 업무별 환산을 다시 계산할 수 있다.
 */
function sizeByResponseSpeed(
  input: GpuSizingInput,
  throughput: GpuThroughput,
  curve: ThroughputCurve,
): GpuSizing {
  const { headroomFactor, gpusPerUnit } = input.capacity
  const { scaling } = throughput
  const resolved: ResolvedLoad[] = input.loads.map((load) => ({
    load,
    throughput: throughputFor(load, throughput.tokensPerGpuPerMonth, curve),
  }))
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizingByResponseSpeed,
    [
      ...resolved.flatMap(({ load, throughput: applied }) => [
        evidenceInput(`monthlyTokens:${load.key}`, load.monthlyTokens, 'tokens/month'),
        ...(load.responseTarget === undefined
          ? []
          : [
              evidenceInput(
                `responseSpeed:${load.key}`,
                load.responseTarget.interactivity,
                'tokens/s/user',
              ),
            ]),
        evidenceInput(
          `throughputPerGpu:${load.key}`,
          applied ?? null,
          'tokens/GPU-month',
          throughput.sourceRef,
        ),
        ...(scaling === undefined
          ? []
          : [
              evidenceInput(
                `baseThroughputPerGpu:${load.key}`,
                throughputFor(load, scaling.baseTokensPerGpuPerMonth, scaling.baseCurve) ?? null,
                'tokens/GPU-month',
                scaling.baseSourceRef,
              ),
            ]),
      ]),
      ...utilizationInputs(scaling),
      headroomInput(input.capacity),
      unitInput(input.capacity),
    ],
    [{ code: ASSUMPTION_CODES.throughputSource, value: throughput.source }],
  )
  const demanding = resolved.filter(({ load }) => load.monthlyTokens.isPositive())
  if (demanding.length === 0) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence)
  }
  const supported = demanding.flatMap(({ load, throughput: applied }) =>
    applied === undefined ? [] : [{ load, throughput: applied }],
  )
  if (supported.length < demanding.length) {
    return unknownSizing(REASON_CODES.responseSpeedUnsupported, ['throughputCurve'], evidence)
  }
  return sizeGroups(groupByThroughput(supported, headroomFactor), gpusPerUnit, evidence)
}

/**
 * 업무마다 자기 측정 곡선의 처리량을 적용한다. 운영점은 응답 속도 목표가 있으면, 목표 응답 속도이고, 없으면, 곡선의
 * 운영점이다. 운영점의 GPU당 초당 토큰을 월 처리량으로 바꾸는 산식은 하드웨어 비교 화면과 같다(monthlyThroughputOf).
 * 근거에는 업무별 월 토큰, 운영점, 초당 토큰과 곡선 출처, 월 처리량, 가동률을 기록한다. 수요가 있는 업무의 곡선이
 * 없으면, 처리량 근거가 없고, 운영점이 측정 범위 밖이면, 측정 곡선이 응답 속도를 지원하지 않으므로, 미산정이다.
 */
function sizeByWorkloadCurves(input: GpuSizingInput, measured: MeasuredCapacity): GpuSizing {
  const { headroomFactor, gpusPerUnit } = input.capacity
  const resolved = input.loads.map((load) => curveLoadOf(load, measured))
  const demanding = resolved.filter(({ load }) => load.monthlyTokens.isPositive())
  const approximated = demanding.some(({ curve }) => curve?.approximated === true)
  const evidence = createEvidence(
    FORMULA_IDS.gpuSizingByWorkloadCurve,
    [
      ...resolved.flatMap(({ load, curve, operatingPoint, tokensPerSecond, throughput }) => [
        evidenceInput(`monthlyTokens:${load.key}`, load.monthlyTokens, 'tokens/month'),
        evidenceInput(`operatingPoint:${load.key}`, operatingPoint ?? null, 'tokens/s/user'),
        evidenceInput(
          `tokensPerSecondPerGpu:${load.key}`,
          tokensPerSecond ?? null,
          'tokens/s',
          curve?.sourceRef,
        ),
        evidenceInput(`throughputPerGpu:${load.key}`, throughput ?? null, 'tokens/GPU-month'),
      ]),
      evidenceInput('utilization', measured.utilization, 'ratio', measured.utilizationSourceRef),
      headroomInput(input.capacity),
      unitInput(input.capacity),
    ],
    [
      { code: ASSUMPTION_CODES.throughputSource, value: 'measured' },
      { code: ASSUMPTION_CODES.secondsPerHour, value: SECONDS_PER_HOUR.toString() },
      { code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() },
      { code: ASSUMPTION_CODES.lengthMatch, value: approximated ? 'nearest_scenario' : 'exact' },
    ],
  )
  if (demanding.length === 0) {
    return calculatedSizing(Decimal.ZERO, Decimal.ZERO, gpusPerUnit, evidence)
  }
  if (demanding.some(({ curve, throughput }) => curve === undefined || throughput?.isZero())) {
    return unknownSizing(REASON_CODES.missingThroughput, ['throughputCurve'], evidence)
  }
  const supported = demanding.flatMap(({ load, throughput }) =>
    throughput === undefined ? [] : [{ load, throughput }],
  )
  if (supported.length < demanding.length) {
    return unknownSizing(REASON_CODES.responseSpeedUnsupported, ['throughputCurve'], evidence)
  }
  return sizeGroups(groupByThroughput(supported, headroomFactor), gpusPerUnit, evidence)
}

/**
 * 업무별 측정 곡선으로 부하 전체를 처리할 때의 GPU당 월 처리량이다. 업무별 처리량의 토큰 가중 조화 평균(Σ 월 토큰 ÷
 * Σ(업무 월 토큰 ÷ 업무 처리량))이므로, 조화 평균 처리량을 모든 업무에 적용하면, 업무별 곡선으로 산정한 GPU 수와 같다.
 * 처리량이 모두 같으면, 공통 처리량이고, 다르면, 1토큰 단위로 반올림한다. 수요가 없거나, 수요가 있는 업무 중 곡선이
 * 없거나 운영점의 처리량을 산정할 수 없는 업무가 있으면, 값이 없다.
 */
export function measuredThroughputOf(
  measured: MeasuredCapacity,
  loads: readonly GpuLoad[],
): Decimal | undefined {
  validateLoads(loads)
  const demanding = loads.filter(({ monthlyTokens }) => monthlyTokens.isPositive())
  const supported = demanding.flatMap((load) => {
    const { throughput } = curveLoadOf(load, measured)
    return throughput === undefined || throughput.isZero() ? [] : [{ load, throughput }]
  })
  if (supported.length === 0 || supported.length < demanding.length) {
    return undefined
  }
  const groups = groupByThroughput(supported, Decimal.ONE)
  const [first] = groups
  if (first !== undefined && groups.length === 1) {
    return first.throughput
  }
  const tokens = groups.reduce((sum, { load }) => sum.plus(load), Decimal.ZERO)
  const gpuMonths = groups.reduce(
    (sum, { load, throughput }) => sum.plus(load.dividedBy(throughput)),
    Decimal.ZERO,
  )
  return tokens.dividedBy(gpuMonths).plus(HALF).floor()
}

/** 부하의 업무 곡선에서 운영점의 초당 토큰과 월 처리량을 구한다. */
function curveLoadOf(load: GpuLoad, measured: MeasuredCapacity): CurveLoad {
  const curve = workloadCurveOf(measured, load.key)
  if (curve === undefined) {
    return { load }
  }
  const operatingPoint = load.responseTarget?.interactivity ?? curve.operatingPoint
  const tokensPerSecond = throughputWithinRange(curve.curve, operatingPoint)
  if (tokensPerSecond === undefined) {
    return { load, curve, operatingPoint }
  }
  const { tokensPerGpuPerMonth } = monthlyThroughputOf({
    tokensPerSecondPerGpu: tokensPerSecond,
    utilization: measured.utilization,
  })
  return { load, curve, operatingPoint, tokensPerSecond, throughput: tokensPerGpuPerMonth }
}

function headroomInput(capacity: GpuCapacity) {
  return evidenceInput(
    'headroomFactor',
    capacity.headroomFactor,
    'factor',
    capacity.headroomFactorSourceRef,
  )
}

function unitInput(capacity: GpuCapacity) {
  return evidenceInput(
    'gpusPerUnit',
    capacity.gpusPerUnit,
    'GPUs/unit',
    capacity.gpusPerUnitSourceRef,
  )
}

/**
 * 부하에 적용하는 처리량이다. 응답 속도 목표가 없으면, 기본 처리량이고, 목표가 있으면, 곡선에서 목표 응답 속도의
 * 처리량이다. 곡선이 없거나 목표 응답 속도가 가장 빠른 측정점보다 빠르면, 값이 없다. 반면 목표 응답 속도가 가장 느린
 * 측정점보다 느리면, 가장 느린 측정점의 처리량을 보수적으로 사용한다.
 */
function throughputFor(
  load: GpuLoad,
  flat: Decimal,
  curve: ThroughputCurve | undefined,
): Decimal | undefined {
  if (load.responseTarget === undefined) {
    return flat
  }
  return curve === undefined ? undefined : throughputAt(curve, load.responseTarget.interactivity)
}

/** 처리량을 다른 가동률로 환산했으면 환산 전 처리량과 두 가동률을 원본 위치와 함께 기록한다. */
function scalingInputs(scaling: ThroughputScaling | undefined) {
  if (scaling === undefined) {
    return []
  }
  return [
    evidenceInput(
      'baseThroughputPerGpu',
      scaling.baseTokensPerGpuPerMonth,
      'tokens/GPU-month',
      scaling.baseSourceRef,
    ),
    ...utilizationInputs(scaling),
  ]
}

/** 처리량을 다른 가동률로 환산했으면 기준 가동률과 목표 가동률을 원본 위치와 함께 기록한다. */
function utilizationInputs(scaling: ThroughputScaling | undefined) {
  if (scaling === undefined) {
    return []
  }
  return [
    evidenceInput(
      'baseUtilization',
      scaling.baseUtilization,
      'ratio',
      scaling.baseUtilizationSourceRef,
    ),
    evidenceInput('targetUtilization', scaling.targetUtilization, 'ratio', scaling.targetSourceRef),
  ]
}

/** 처리량이 같은 부하를 합친다. 같은 처리량으로 나누는 부하는 합친 뒤 한 번 나눠 반올림 횟수를 줄인다. */
function groupByThroughput(loads: readonly SupportedLoad[], headroomFactor: Decimal): LoadGroup[] {
  const groups = new Map<string, { throughput: Decimal; tokens: Decimal }>()
  for (const { load, throughput } of loads) {
    const key = throughput.toString()
    const group = groups.get(key)
    groups.set(key, {
      throughput,
      tokens: (group?.tokens ?? Decimal.ZERO).plus(load.monthlyTokens),
    })
  }
  return [...groups.values()].map(({ throughput, tokens }) => ({
    load: tokens.times(headroomFactor),
    throughput,
  }))
}

function sizeGroups(
  groups: readonly LoadGroup[],
  gpusPerUnit: Decimal,
  evidence: Evidence,
): CalculatedGpuSizing {
  const exactGpus = groups.reduce(
    (sum, { load, throughput }) => sum.plus(load.dividedBy(throughput)),
    Decimal.ZERO,
  )
  return calculatedSizing(exactGpus, requiredGpusFor(groups, exactGpus), gpusPerUnit, evidence)
}

/**
 * 나눗셈 몫은 소수점 이하 12자리에서 반올림하므로, 몫의 합을 올림한 GPU 수가 실제 필요 수와 1개 다를 수 있다.
 * 따라서 올림한 GPU 수로 수요를 처리할 수 없으면 1개를 더하고, 1개 적은 GPU 수로도 처리할 수 있으면 1개를 뺀다.
 * 반올림 오차의 합은 1보다 작으므로 1개만 조정하면 된다.
 */
function requiredGpusFor(groups: readonly LoadGroup[], exactGpus: Decimal): Decimal {
  const ceiling = exactGpus.ceil()
  if (!canServe(groups, ceiling)) {
    return ceiling.plus(Decimal.ONE)
  }
  const fewer = ceiling.minus(Decimal.ONE)
  return !fewer.isNegative() && canServe(groups, fewer) ? fewer : ceiling
}

/**
 * GPU 수로 모든 부하를 처리할 수 있는지 반올림 없이 확인한다. Σ 부하 ÷ 처리량 ≤ GPU 수의 양변에 처리량의 곱을
 * 곱해 정수끼리 비교한다. 소수점 이하 12자리 값에 10^12를 곱하면 정수이므로 곱셈과 나눗셈에서 반올림이 없다.
 */
function canServe(groups: readonly LoadGroup[], gpus: Decimal): boolean {
  const scaled = groups.map(({ load, throughput }) => ({
    load: load.times(EXACT_SCALE),
    throughput: throughput.times(EXACT_SCALE),
  }))
  const common = scaled.reduce((product, { throughput }) => product.times(throughput), Decimal.ONE)
  const demand = scaled.reduce(
    (sum, { load, throughput }) => sum.plus(load.times(common.dividedBy(throughput))),
    Decimal.ZERO,
  )
  return demand.compare(gpus.times(common)) <= 0
}

function validateLoads(loads: readonly GpuLoad[]): void {
  const keys = new Set<string>()
  for (const load of loads) {
    requireIdentifier(load.key, 'loads')
    requireNonNegative(load.monthlyTokens, 'monthlyTokens')
    if (keys.has(load.key)) {
      throw new InvalidInputError('loads', `같은 키의 부하가 두 번 있다: '${load.key}'`)
    }
    keys.add(load.key)
  }
}

function totalOf(loads: readonly GpuLoad[]): Decimal {
  return loads.reduce((sum, { monthlyTokens }) => sum.plus(monthlyTokens), Decimal.ZERO)
}

function unknownSizing(
  reasonCode: string,
  missingFields: readonly string[],
  evidence: Evidence,
): UnknownGpuSizing {
  const sizing: UnknownGpuSizing = {
    status: 'unknown',
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    evidence,
  }
  return Object.freeze(sizing)
}

function calculatedSizing(
  exactGpus: Decimal,
  requiredGpus: Decimal,
  gpusPerUnit: Decimal,
  evidence: Evidence,
): CalculatedGpuSizing {
  const units = requiredGpus.dividedBy(gpusPerUnit).ceil()
  const sizing: CalculatedGpuSizing = {
    status: 'calculated',
    exactGpus,
    requiredGpus,
    units,
    provisionedGpus: units.times(gpusPerUnit),
    evidence,
  }
  return Object.freeze(sizing)
}
