import type { ThroughputInput } from '@/application/dtos/scenario-input'
import type {
  ThroughputCurveValue,
  ThroughputPointValue,
} from '@/domain/platform/benchmarks/throughput-revision'

/** 발행한 성능 곡선이다(BenchmarkGroup, K1·K2). 측정값은 원본 초당 값이며, 월 환산은 선택(K3)에서 한다. */
export interface BenchmarkGroupDto {
  readonly revisionId: string
  readonly logicalKey: string
  readonly curveId: string
  readonly model: string
  readonly hardwareId: string
  readonly framework: string
  readonly precision: string
  readonly specDecoding: string
  readonly disaggregated: boolean
  readonly isl: number | null
  readonly osl: number | null
  readonly measuredAt: string
  readonly metrics: ThroughputCurveValue['metrics']
  readonly selectionRule: string
  readonly points: readonly ThroughputPointValue[]
  readonly sourceRowCount: number
  readonly dominatedCount: number
  readonly reducedCount: number
  readonly runUrl: string | null
  readonly image: string | null
  readonly evidenceIds: readonly string[]
}

export interface BenchmarkGroupPageDto {
  readonly releaseId: string
  readonly items: readonly BenchmarkGroupDto[]
  readonly nextCursor: string | null
}

export interface BenchmarkSelectionRequest {
  readonly releaseId: string
  readonly optionId: string
  readonly workloadId: string
  readonly revisionId: string
  /** 월 평균 가동률이다. 0보다 크고 1 이하다. */
  readonly utilization: string
  /** 목표 응답 속도(사용자당 초당 토큰)다. 없으면 최대 처리량 측정점을 사용한다. */
  readonly targetInteractivity?: string
}

/** 대안·업무에 바인딩한 성능 선택의 계산 입력이다(K3). 저장하지 않는다. */
export interface BenchmarkSelectionDto {
  readonly releaseId: string
  readonly optionId: string
  readonly workloadId: string
  readonly revisionId: string
  readonly utilization: string
  readonly throughput: ThroughputInput
  readonly basis: {
    readonly curveId: string
    readonly operatingPoint: 'target' | 'max_throughput'
    readonly targetInteractivity: string | null
  }
}
