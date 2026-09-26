import type { EvidenceDto } from '@/application/dtos/common'
import type { ThroughputInput } from '@/application/dtos/scenario-input'
import type { MeasurementField } from '@/application/ports/throughput-measurement-parser'

/** 가져온 처리량 측정값 하나다. */
export interface ThroughputMeasurementDto {
  readonly rowNumber: number
  readonly model: string
  readonly hardware: string
  /** 응답 속도(사용자당 초당 토큰)다. */
  readonly interactivity: string
  readonly tokensPerSecondPerGpu: string
  /** 기준정보의 가동률을 적용한 GPU당 월 처리량이다. */
  readonly tokensPerGpuPerMonth: string
  readonly source: string
  readonly measuredAt: string
  readonly evidence: EvidenceDto
}

/** 같은 모델, 하드웨어, 출처의 측정값으로 만든 처리량 곡선이다. */
export interface ThroughputCurveImportDto {
  readonly model: string
  readonly hardware: string
  readonly source: string
  /** 곡선에 사용한 측정값의 행 번호다. 응답 속도가 낮은 순서다. */
  readonly rowNumbers: readonly number[]
  /** 응답 속도가 같거나 더 빠른 측정값의 처리량이 같거나 높아 곡선에서 제외한 행 번호다. */
  readonly excludedRowNumbers: readonly number[]
  /**
   * 시나리오에 그대로 적용할 처리량 입력이다. 곡선과 함께, 응답 속도 목표가 없는 업무에 적용할 기본 처리량으로
   * 가장 느린 응답 속도의 처리량(최대 부하의 처리량)을 담는다.
   */
  readonly throughput: ThroughputInput
}

export interface MeasurementRowErrorDto {
  readonly rowNumber: number
  readonly field?: MeasurementField
  readonly code: string
  readonly message: string
}

/** 처리량 측정값 가져오기 결과다. 오류가 있는 행을 빼고 나머지 행을 가져온다. */
export interface ThroughputImportDto {
  /** 월 처리량으로 바꿀 때 적용한 가동률이다. */
  readonly utilization: { readonly value: string; readonly sourceRef?: string }
  readonly measurements: readonly ThroughputMeasurementDto[]
  /** 모델, 하드웨어, 출처의 조합이 파일에 처음 나온 순서다. */
  readonly curves: readonly ThroughputCurveImportDto[]
  /** 행 번호 순서다. */
  readonly errors: readonly MeasurementRowErrorDto[]
}
