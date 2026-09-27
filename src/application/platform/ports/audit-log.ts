import type { AuditEvent } from '@/domain/platform/audit/audit-event'

export type NewAuditEvent = Omit<AuditEvent, 'id'>

/** 감사 기록은 유스케이스의 업무 트랜잭션 안에서만 추가한다. */
export interface AuditLog {
  append(event: NewAuditEvent): Promise<void>
}
