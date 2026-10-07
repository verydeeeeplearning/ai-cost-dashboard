import type { EnterpriseScope } from '@/domain/enterprise/context'

/** 기존 인증과 현재 이용권으로만 조회하는 출력 참조다. 접근 권한이나 token을 발급하지 않는다. */
export interface EnterpriseReviewShare extends EnterpriseScope {
  readonly id: string
  readonly exportId: string
  readonly createdBy: string
  readonly logicalCommandId: string
  readonly commandHash: string
  readonly createdAt: string
  readonly revokedAt: string | null
  readonly revocationEventId: string | null
}
export interface EnterpriseReviewShareEvent extends EnterpriseScope {
  readonly id: string
  readonly shareId: string
  readonly actorUserId: string
  readonly logicalCommandId: string
  readonly commandHash: string
  readonly action: 'created' | 'revoked'
  readonly occurredAt: string
}
export interface EnterpriseReviewShareRepository {
  insert(share: EnterpriseReviewShare, event: EnterpriseReviewShareEvent): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<EnterpriseReviewShare | null>
  getByCommand(
    scope: EnterpriseScope,
    actorUserId: string,
    logicalCommandId: string,
  ): Promise<EnterpriseReviewShare | null>
  /** 이미 취소된 참조는 사건을 더 만들지 않는다. 최초 취소만 true다. */
  revoke(share: EnterpriseReviewShare, event: EnterpriseReviewShareEvent): Promise<boolean>
}
