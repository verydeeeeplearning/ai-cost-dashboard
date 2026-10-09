import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'

/** 현재 역할·고정 증거/권리 및 strict payload/hash를 검증한 정책만 반환한다. 미연결은 unknown이다. */
export interface ContractTransitionRecognitionReader {
  readFixed(
    context: RequestContext,
    scope: EnterpriseScope,
    contractRevisionId: string,
    policyRevisionId: string,
  ): Promise<ContractTransitionRecognitionRevision | null>
}
