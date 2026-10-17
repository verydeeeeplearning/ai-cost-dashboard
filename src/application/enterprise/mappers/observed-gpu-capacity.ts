import { PlatformError } from '@/application/platform/platform-errors'
import type { PublicEconomicCalculationInput } from '../ports/public-economic-references'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import { Decimal } from '@/domain/value-objects/decimal'
import { sizeGpus } from '@/domain/services/gpu-sizing'
import { sizeProvisionedCapacity } from '@/domain/goodput/throughput'

export interface ObservedGpuCapacityInput {
  readonly benchmark: Extract<PublicEconomicCalculationInput, { kind: 'benchmark' }>
  readonly metadata: PublicEconomicReferenceMetadata
  readonly workload: {
    readonly model: string
    readonly hardwareId: string
    readonly framework: string
    readonly precision: string
    readonly inputTokens: string
    readonly outputTokens: string
  }
  readonly operatingPoint: { readonly userTokensPerSecond: string; readonly concurrency: number }
  readonly requests: string
  readonly hours: string
  readonly utilization: string
  readonly headroomFactor: string
  readonly gpusPerUnit: number
  readonly peakWindow: { readonly requests: string; readonly seconds: string } | null
}

/** 현재 공개 자료의 이용권은 호출자가 확인합니다. 월평균을 피크나 품질 통과량으로 바꾸지 않습니다. */
export function planObservedGpuCapacity(input: ObservedGpuCapacityInput) {
  const fail = (reason: string): never => {
    throw new PlatformError('VALIDATION_REQUIRED', reason)
  }
  const number = (raw: string, field: string) => {
    if (typeof raw !== 'string' || raw.length > 40) return fail(field)
    const value = Decimal.parse(raw)
    if (value.isNegative() || value.compare(Decimal.parse('1000000000000')) > 0) return fail(field)
    return value
  }
  const { benchmark, metadata } = input
  if (
    benchmark.kind !== 'benchmark' ||
    metadata.kind !== 'benchmark' ||
    metadata.sourceKind !== 'public_benchmark' ||
    metadata.parserVersion !== 'benchmark-snapshot/1' ||
    metadata.syntheticDependency !== false ||
    metadata.unit !== 'tokens_per_second_per_gpu' ||
    metadata.conditions.benchmarkType !== 'fixed' ||
    benchmark.fixed.revisionId !== metadata.revisionId ||
    benchmark.fixed.itemId !== metadata.itemId ||
    benchmark.fixed.normalizedHash !== metadata.normalizedHash
  )
    return fail('BENCHMARK_IDENTITY_MISMATCH')
  for (const key of [
    'model',
    'hardwareId',
    'framework',
    'precision',
    'inputTokens',
    'outputTokens',
  ] as const) {
    const value = input.workload[key]
    if (!value || metadata.conditions[key] !== value) return fail('BENCHMARK_WORKLOAD_MISMATCH')
  }
  const requests = number(input.requests, 'requests')
  const inputTokens = number(input.workload.inputTokens, 'inputTokens')
  const output = number(input.workload.outputTokens, 'outputTokens')
  // 이 등록 parser의 tput_per_gpu는 입력과 출력을 합한 토큰입니다.
  const tokensPerRequest = inputTokens.plus(output)
  const hours = number(input.hours, 'hours')
  const utilization = number(input.utilization, 'utilization')
  const headroom = number(input.headroomFactor, 'headroomFactor')
  if (
    !requests.isInteger() ||
    !inputTokens.isInteger() ||
    !inputTokens.isPositive() ||
    !output.isInteger() ||
    !output.isPositive() ||
    !hours.isPositive() ||
    !utilization.isPositive() ||
    utilization.compare(Decimal.ONE) > 0 ||
    headroom.compare(Decimal.ONE) < 0 ||
    !Number.isSafeInteger(input.gpusPerUnit) ||
    input.gpusPerUnit < 1 ||
    input.gpusPerUnit > 1024 ||
    !Number.isSafeInteger(input.operatingPoint.concurrency) ||
    input.operatingPoint.concurrency < 1
  )
    return fail('INVALID_GPU_CAPACITY_INPUT')
  const speed = number(input.operatingPoint.userTokensPerSecond, 'userTokensPerSecond')
  if (!speed.isPositive()) return fail('INVALID_OPERATING_POINT')
  const points = benchmark.points.filter(
    (point) =>
      point.length >= 3 &&
      typeof point[0] === 'string' &&
      number(point[0], 'benchmark.userTokensPerSecond').equals(speed) &&
      point[2] === input.operatingPoint.concurrency,
  )
  if (points.length !== 1 || typeof points[0]![1] !== 'string')
    return fail('EXACT_OPERATING_POINT_REQUIRED')
  const throughput = number(points[0]![1] as string, 'benchmark.tokensPerGpuSecond')
  if (!throughput.isPositive()) return fail('ZERO_BENCHMARK_CAPACITY')
  const seconds = hours.times(Decimal.fromInteger(3600))
  const monthly = sizeGpus({
    loads: [{ key: 'case-workload', monthlyTokens: requests.times(tokensPerRequest) }],
    capacity: {
      headroomFactor: headroom,
      gpusPerUnit: Decimal.fromInteger(input.gpusPerUnit),
      throughput: {
        tokensPerGpuPerMonth: throughput.times(utilization).times(seconds),
        source: 'measured',
        sourceRef: `${metadata.revisionId}:${metadata.itemId}`,
      },
    },
  })
  if (monthly.status !== 'calculated') return fail('MONTHLY_CAPACITY_UNAVAILABLE')
  const peak = (() => {
    if (!input.peakWindow)
      return { status: 'unknown' as const, reasonCode: 'PEAK_WINDOW_NOT_DECLARED' }
    const demand = number(input.peakWindow.requests, 'peakWindow.requests')
    const window = number(input.peakWindow.seconds, 'peakWindow.seconds')
    if (
      !demand.isInteger() ||
      demand.compare(requests) > 0 ||
      !window.isPositive() ||
      window.compare(seconds) > 0
    )
      return fail('INVALID_PEAK_WINDOW')
    const sized = sizeProvisionedCapacity({
      demand: demand.times(tokensPerRequest).times(headroom),
      perChipQuantity: throughput.times(utilization).times(window),
      rentalUnit: input.gpusPerUnit,
    })
    if (sized.status !== 'calculated') return fail('PEAK_CAPACITY_UNAVAILABLE')
    return {
      status: 'calculated' as const,
      requiredGpus: sized.requiredChips.toString(),
      provisionedGpus: sized.provisionedChips.toString(),
    }
  })()
  const monthlyCount = monthly.provisionedGpus.toString()
  return {
    policy: 'observed_gpu_capacity/1' as const,
    throughputTokenBasis: 'input_plus_output' as const,
    monthly: {
      status: 'calculated' as const,
      requiredGpus: monthly.requiredGpus.toString(),
      provisionedGpus: monthlyCount,
      evidence: monthly.evidence,
    },
    peak,
    provisionedGpus:
      peak.status === 'unknown'
        ? null
        : monthly.provisionedGpus.compare(Decimal.parse(peak.provisionedGpus)) >= 0
          ? monthlyCount
          : peak.provisionedGpus,
    basis: structuredClone(input),
    assumptions: [
      'DECLARED_UTILIZATION',
      'DECLARED_HEADROOM',
      'LINEAR_PER_GPU_SCALING',
      'DECLARED_PEAK_WINDOW',
    ],
    customerQualityConfirmed: false as const,
    completeResponseTimeConfirmed: false as const,
    deploymentTopologyConfirmed: false as const,
    selectionRecommended: false as const,
  }
}
