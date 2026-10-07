import type { Actor } from '@/domain/platform/access/authorize'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseCurrentActor } from './current-access-reader'

/** 공개 권리 검토는 현재 가격 발행자, 조직 권리 검토는 현재 조직 관리자에게만 허용한다. */
export interface EnterpriseEvidenceWriteAccessReader {
  requireEvidenceWrite(
    actor: Actor,
    context: EnterpriseEvidenceContext,
  ): Promise<EnterpriseCurrentActor>
}
