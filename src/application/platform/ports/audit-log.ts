import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import type { AuditAction } from '@/domain/platform/audit/audit-action'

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
  readonly cursor?: { readonly id: number; readonly occurredAt: Date }
}

export interface AuditReader {
  list(organizationId: string, query: AuditListQuery): Promise<readonly AuditEvent[]>
}
