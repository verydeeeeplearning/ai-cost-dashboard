import type { IngestionRunStatus } from '@/application/platform/ports/ingestion'
import type { PipelineExecution } from '@/domain/reference-data/published-data-manifest'

/** 수집 실행의 요약이다(RunRef). 원문, 후보, 오류 메시지는 포함하지 않는다. */
export interface IngestionRunDto {
  readonly pipelineExecution?: PipelineExecution
  readonly runId: string
  readonly sourceId: string
  readonly status: IngestionRunStatus
  readonly pageCount: number
  readonly recordCount: number
  readonly lastErrorCode: string | null
}
