import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseLineageNode } from '@/domain/enterprise/lineage'
/** 노드 본문은 서버의 고정 저장소에서 조회합니다. 요청의 합성·권리 라벨로 대체하지 않습니다. */
export interface EnterpriseEvidenceLineageReader {
  getNode(ref: EnterpriseEvidenceRef): Promise<EnterpriseLineageNode | null>
}
