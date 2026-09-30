import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import type { ActivityOrigin } from '@/application/platform/dtos/activity'

export type ActivityGroup =
  | 'organization'
  | 'membership'
  | 'project'
  | 'scenario'
  | 'calculation'
  | 'budget'
  | 'sharing'
  | 'system'

export type NewAuditEvent = Omit<AuditEvent, 'id'>

/** 감사 기록은 유스케이스의 업무 트랜잭션 안에서만 추가한다. */
export interface AuditLog {
  append(event: NewAuditEvent): Promise<void>
}

export interface AuditListQuery {
  readonly limit: number
  readonly from?: Date
  readonly to?: Date
  readonly actions?: readonly AuditAction[]
  readonly actorUserId?: string
  readonly group?: ActivityGroup
  readonly cursor?: {
    readonly id: number
    readonly occurredAt: Date
    readonly origin?: ActivityOrigin
    readonly resourceId?: string
    readonly exactOccurredAt?: string
  }
}

export interface AuditReader {
  /** organizationId가 null이면 조직이 없는 공개 가격·플랫폼 감사를 읽는다. */
  list(organizationId: string | null, query: AuditListQuery): Promise<readonly AuditEvent[]>
}
