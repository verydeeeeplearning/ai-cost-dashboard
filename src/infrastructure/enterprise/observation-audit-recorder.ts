import 'server-only'
import type { ObservationAuditRecorder } from '@/application/enterprise/observation-audit'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'

/** 등록된 사전과 같은 transaction의 audit만 사용한다. 감사 오류는 전체 업무를 rollback한다. */
export const recordEnterpriseObservationAudit: ObservationAuditRecorder = async (
  tx,
  context,
  event,
) => {
  try {
    await recordAuditEvent(
      context,
      {
        organizationId: event.organizationId,
        action: `enterprise.${event.action}`,
        targetId: event.targetId,
        beforeRevisionId: event.previousRevisionId,
        afterRevisionId: event.revisionId,
        details: {
          revisionId: event.revisionId,
          generation: event.generation,
          recordKind: event.recordKind,
          sourceHash: event.sourceHash,
        },
      },
      tx.audit,
    )
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
