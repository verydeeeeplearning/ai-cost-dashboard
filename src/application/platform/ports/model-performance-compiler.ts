import type {
  CandidateRecord,
  CatalogSourceRecord,
  EvidenceRecord,
  IngestionRunRecord,
} from './ingestion'

export interface PerformanceExclusion {
  readonly candidateId: string
  readonly reason: string
}
export interface CompiledModelPerformance {
  readonly snapshotId: string
  readonly contentHash: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly sourceMetadata: Readonly<Record<string, unknown>>
}

/** 외부 형식 검증과 정규 내용 생성이다. DB 조회·쓰기·포인터 전환은 수행하지 않는다. */
export interface ModelPerformanceCompiler {
  compile(input: {
    readonly source: CatalogSourceRecord
    readonly run: IngestionRunRecord
    readonly candidates: readonly CandidateRecord[]
    readonly excluded: readonly PerformanceExclusion[]
    readonly evidence: readonly EvidenceRecord[]
  }): Promise<CompiledModelPerformance>
}
