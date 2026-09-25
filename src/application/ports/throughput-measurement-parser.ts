/** 측정값 파일의 열이다. 모델, 하드웨어, 응답 속도, GPU당 처리량, 출처, 측정일 순서다. */
export const MEASUREMENT_FIELDS = [
  'model',
  'hardware',
  'interactivity',
  'tokensPerSecondPerGpu',
  'source',
  'measuredAt',
] as const

export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]

/**
 * 처리량 측정값 파일의 행 하나다. 값은 앞뒤 공백을 지운 비어 있지 않은 문자열이다.
 * 수치 열은 10진 문자열 형식이고 측정일은 YYYY-MM-DD 형식이다. 값의 범위는 유스케이스가 검사한다.
 */
export interface ThroughputMeasurementRecord {
  /** 머리글을 1행으로 센 행 번호다. 스프레드시트의 행 번호와 같다. */
  readonly rowNumber: number
  readonly model: string
  readonly hardware: string
  /** 응답 속도다. 사용자당 초당 토큰이다. */
  readonly interactivity: string
  /** GPU 1개의 초당 토큰 처리량이다. */
  readonly tokensPerSecondPerGpu: string
  readonly source: string
  readonly measuredAt: string
}

/** 행 하나의 오류다. 열 개수처럼 행 전체의 오류이면 field가 없다. */
export interface MeasurementRowError {
  readonly rowNumber: number
  readonly field?: MeasurementField
  readonly code: string
  readonly message: string
}

export interface ParsedThroughputMeasurements {
  readonly records: readonly ThroughputMeasurementRecord[]
  readonly errors: readonly MeasurementRowError[]
}

/**
 * 처리량 측정값 파일을 읽는다. 형식이 잘못된 행은 행 번호와 함께 오류로 반환하고 나머지 행은 읽는다.
 * 필수 열이 없는 것처럼 파일 전체를 읽을 수 없으면 INVALID_MEASUREMENT_FILE 오류를 던진다.
 */
export interface ThroughputMeasurementParser {
  parse(text: string): ParsedThroughputMeasurements
}
