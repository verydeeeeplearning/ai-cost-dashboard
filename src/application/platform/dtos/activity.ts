import { AUDIT_ACTIONS, type AuditAction } from '@/domain/platform/audit/audit-action'

export type ActivityOrigin = 'audit' | 'revision' | 'calculation'
export type ActivityAction =
  AuditAction | 'scenario.revision_saved' | 'calculation.completed' | 'calculation.failed'
export const ACTIVITY_ACTIONS: readonly ActivityAction[] = Object.freeze([
  ...AUDIT_ACTIONS,
  'scenario.revision_saved',
  'calculation.completed',
  'calculation.failed',
])

export interface AuditEventView {
  readonly id: string
  readonly action: ActivityAction
  readonly actor:
    | {
        readonly kind: 'user'
        readonly user: {
          readonly id: string
          readonly displayName: string | null
          readonly isDeleted?: boolean
        }
      }
    | { readonly kind: 'system'; readonly source: string }
  readonly target: { readonly type: string; readonly id: string; readonly label: string | null }
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string | null
  readonly reason: string | null
  readonly details: Readonly<Record<string, unknown>>
  readonly requestId: string
  readonly occurredAt: string
  readonly origin: ActivityOrigin
}
