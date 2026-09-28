import type { ActivityAction, ActivityOrigin } from '@/application/platform/dtos/activity'
import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import type { AuditListQuery } from './audit-log'

/** 추가만 가능한 기록 3종류를 시각과 출처로 정렬하는 읽기 포트다. */
export interface ActivityRecord {
  readonly id: string
  readonly action: ActivityAction
  readonly actor: AuditEvent['actor']
  readonly target: AuditEvent['target']
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string | null
  readonly reason: string | null
  readonly details: AuditEvent['details']
  readonly requestId: string
  readonly occurredAt: string
  readonly origin: ActivityOrigin
}

export interface ActivityReader {
  list(organizationId: string, query: AuditListQuery): Promise<readonly ActivityRecord[]>
}
