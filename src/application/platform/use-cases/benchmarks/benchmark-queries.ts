import type {
  BenchmarkGroupDto,
  BenchmarkGroupPageDto,
  BenchmarkSelectionDto,
  BenchmarkSelectionRequest,
} from '@/application/platform/dtos/benchmarks'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BenchmarkCurveFilter,
  PublishedBenchmarkReader,
} from '@/application/platform/ports/published-benchmarks'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import { monthlyThroughputOf } from '@/domain/services/throughput'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createThroughputCurve,
  throughputWithinRange,
} from '@/domain/value-objects/throughput-curve'

export function benchmarkGroupDto(curve: ThroughputRevision): BenchmarkGroupDto {
  return {
    revisionId: curve.id,
    logicalKey: curve.logicalKey,
    curveId: curve.curveId,
    model: curve.model,
    hardwareId: curve.hardwareId,
    framework: curve.framework,
    precision: curve.precision,
    specDecoding: curve.specDecoding,
    disaggregated: curve.disaggregated,
    isl: curve.isl,
    osl: curve.osl,
    measuredAt: curve.date,
    metrics: curve.metrics,
    selectionRule: curve.selectionRule,
    points: curve.points,
    sourceRowCount: curve.sourceRowCount,
    dominatedCount: curve.dominatedCount,
    reducedCount: curve.reducedCount,
    runUrl: curve.runUrl ?? null,
    image: curve.image ?? null,
    evidenceIds: curve.evidenceIds,
  }
}

/**
 * 발행한 공개 성능 곡선을 조회한다(UC25, K1·K2). 익명 조회이므로 공개 발행 릴리스에 포함된 곡선만 반환하고, 조직
 * 계약 릴리스와 발행하지 않은 개정은 존재를 알리지 않는다.
 */
export class ReadBenchmarkGroups {
  constructor(private readonly reader: PublishedBenchmarkReader) {}

  async list(
    query: Omit<BenchmarkCurveFilter, 'cursor'> & {
      readonly releaseId?: string
      readonly cursor?: string
    },
  ): Promise<BenchmarkGroupPageDto> {
    const { releaseId: requested, ...filter } = query
    const releaseId = requested ?? (await this.reader.currentPublicReleaseId())
    if (releaseId === null) throw new PlatformError('NOT_FOUND')
    const page = await this.reader.listReleaseCurves(releaseId, filter)
    if (page === null) throw new PlatformError('NOT_FOUND')
    return { releaseId, items: page.items.map(benchmarkGroupDto), nextCursor: page.nextCursor }
  }

  async get(revisionId: string): Promise<BenchmarkGroupDto> {
    const curve = await this.reader.findPublishedCurve(revisionId)
    if (curve === null) throw new PlatformError('NOT_FOUND')
    return benchmarkGroupDto(curve)
  }
}

function invalid(path: string, code: string, message: string): PlatformError {
  return new PlatformError('VALIDATION_FAILED', message, { fieldErrors: [{ path, code, message }] })
}

function decimalOf(text: string): Decimal | null {
  try {
    return Decimal.parse(text)
  } catch {
    return null
  }
}

/**
 * 대안·업무에 적용할 성능 곡선을 계산 입력으로 바꾼다(UC26, K3). 같은 릴리스의 발행 곡선만 선택하고, 측정점과 목표
 * 응답 속도의 처리량을 기존 월 환산(초당 값 × 3,600 × 730 × 가동률, 1토큰 미만 버림)으로 바꾼다. 측정 범위 밖의
 * 목표는 추정하지 않고 거부한다. 선택을 저장하지 않으며, 저장은 시나리오 개정본 저장(D8)이 수행한다.
 */
export class SelectBenchmarkCurve {
  constructor(private readonly reader: PublishedBenchmarkReader) {}

  async execute(request: BenchmarkSelectionRequest): Promise<BenchmarkSelectionDto> {
    const utilization = decimalOf(request.utilization)
    if (utilization === null || !utilization.isPositive() || utilization.compare(Decimal.ONE) > 0)
      throw invalid('utilization', 'UTILIZATION_INVALID', '가동률은 0보다 크고 1 이하여야 한다.')
    const curve = await this.reader.findReleaseCurve(request.releaseId, request.revisionId)
    if (curve === null) throw new PlatformError('NOT_FOUND')
    const measured = createThroughputCurve(
      curve.points.map((point) => ({
        interactivity: Decimal.parse(point.interactivity),
        throughput: Decimal.parse(point.throughput),
      })),
    )
    const monthly = (tokensPerSecondPerGpu: Decimal) =>
      monthlyThroughputOf({ tokensPerSecondPerGpu, utilization }).tokensPerGpuPerMonth.toString()
    let operating = measured.points[0]!.throughput
    if (request.targetInteractivity !== undefined) {
      const target = decimalOf(request.targetInteractivity)
      const value = target === null ? undefined : throughputWithinRange(measured, target)
      if (value === undefined)
        throw invalid(
          'targetInteractivity',
          'THROUGHPUT_OUT_OF_RANGE',
          '목표 응답 속도가 측정 범위 밖이다. 측정하지 않은 처리량은 추정하지 않는다.',
        )
      operating = value
    }
    return {
      releaseId: request.releaseId,
      optionId: request.optionId,
      workloadId: request.workloadId,
      revisionId: curve.id,
      utilization: request.utilization,
      throughput: {
        tokensPerGpuPerMonth: monthly(operating),
        source: 'measured',
        sourceRef: `benchmark-revision:${curve.id}`,
        measuredAt: curve.date,
        curve: measured.points.map((point) => ({
          interactivity: point.interactivity.toString(),
          tokensPerGpuPerMonth: monthly(point.throughput),
        })),
      },
      basis: {
        curveId: curve.curveId,
        operatingPoint: request.targetInteractivity === undefined ? 'max_throughput' : 'target',
        targetInteractivity: request.targetInteractivity ?? null,
      },
    }
  }
}
