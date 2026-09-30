/** 가격 관리자가 올린 참조 파일이다. 파일 이름은 근거 주소에만 사용하고, 경로와 제어 문자는 지운다. */
export interface ReferenceFileImportRequest {
  readonly sourceId: string
  readonly format: 'csv' | 'json'
  readonly fileName: string
  readonly bytes: Uint8Array
}

/** 파일 입력 결과다. 같은 파일을 다시 올리면 기존 실행을 duplicate로 반환한다. */
export interface ReferenceFileImportResultDto {
  readonly runId: string
  readonly evidenceId: string
  readonly duplicate: boolean
  readonly status: 'completed' | 'partial' | 'failed'
  readonly candidateCount: number
  readonly blockingCount: number
  readonly warningCount: number
}
