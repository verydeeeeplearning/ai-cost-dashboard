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
  /** 시나리오에 그대로 적용할 처리량 입력이다. 출처는 측정값이다. */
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
  /** 행 번호 순서다. */
  readonly errors: readonly MeasurementRowErrorDto[]
}
