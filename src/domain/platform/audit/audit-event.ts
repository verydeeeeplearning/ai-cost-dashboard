import type { AuditAction } from './audit-action'

export type AuditActor =
  | { readonly kind: 'user'; readonly userId: string }
  | { readonly kind: 'system'; readonly source: string }

/** 이름, 이메일, 시나리오 입력을 복사하지 않는 감사 기록이다. */
export interface AuditEvent {
  readonly id: number
  readonly organizationId: string | null
  readonly actor: AuditActor
  readonly action: AuditAction
  readonly target: { readonly type: string; readonly id: string }
  readonly requestId: string
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string | null
  readonly reason: string | null
  readonly details: Readonly<Record<string, string | number | boolean | readonly string[] | null>>
  readonly occurredAt: Date
}
