import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { CatalogSourceRecord, EvidenceRecord } from './ingestion'

/** 원문 근거의 요약이다. 원문 바이트는 포함하지 않는다. */
export interface EvidenceSummaryRecord extends EvidenceRecord {
  readonly sourceKind: CatalogSourceRecord['kind']
  /** 철회하지 않은 공개 정상 발행 릴리스의 항목에 연결한 공개 근거이면 true다. */
  readonly published: boolean
}

export interface EvidenceFile {
  readonly evidence: EvidenceRecord
  readonly bytes: Uint8Array
}

/**
 * 원문 근거의 읽기 포트다. 원문 쓰기는 수집 저장소가 후보와 같은 트랜잭션에서 수행한다. 원문은 허용한 범위 목록을 조회
 * 조건에 포함해 읽으며, 다른 범위의 같은 원문 해시로 원문을 찾지 않는다. DB를 읽지 못하면 EVIDENCE_UNAVAILABLE
 * 오류를 던지고, 빈 원문을 반환하지 않는다.
 */
export interface EvidenceStore {
  findSummary(evidenceId: string): Promise<EvidenceSummaryRecord | null>
  readFile(
    evidenceId: string,
    allowedScopes: readonly ReferenceScope[],
  ): Promise<EvidenceFile | null>
}
