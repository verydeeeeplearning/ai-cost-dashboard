import type { RequestContext } from '@/application/platform/request-context'
import type { AuditLog } from '@/application/platform/ports/audit-log'
export interface EnterpriseEvidenceAuditEvent {
  readonly action:
    | 'enterprise.evidence.recorded'
    | 'enterprise.evidence.source_created'
    | 'enterprise.evidence.source_revised'
    | 'enterprise.evidence.state_changed'
    | 'enterprise.evidence.rights_reviewed'
    | 'enterprise.evidence.applicability_recorded'
  readonly organizationId: string | null
  readonly targetId: string
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string
  readonly details: {
    readonly revisionId: string
    readonly generation: number
    readonly dataMode: 'public' | 'demo' | 'customer'
    readonly reasonCode: string
  }
}
export type RecordEnterpriseEvidenceAudit = (
  context: RequestContext,
  event: EnterpriseEvidenceAuditEvent,
  audit: AuditLog,
) => Promise<void>
