import 'server-only'
import type { OperatingAuditRecorder } from '@/application/enterprise/ports/operating-unit-of-work'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'

/** 등록한 metadata와 같은 tx.audit에 원자 기록하며 실패는 업무 전체를 되돌린다. */
export const recordEnterpriseOperatingAudit: OperatingAuditRecorder = async (
  context,
  change,
  tx,
) => {
  try {
    const event = change.eventId !== null
    await recordAuditEvent(
      context,
      {
        organizationId: change.organizationId,
        action: event
          ? 'enterprise.redeployment_event_recorded'
          : change.kind === 'operating_model'
            ? 'enterprise.operating_model_revised'
            : change.kind === 'demand_policy'
              ? 'enterprise.demand_policy_revised'
              : 'enterprise.redeployment_plan_revised',
        targetId: change.targetId,
        beforeRevisionId: change.beforeRevisionId,
        afterRevisionId: change.afterRevisionId,
        details: {
          serviceId: change.serviceId,
          revisionId: change.afterRevisionId,
          generation: change.generation,
          dataMode: change.dataMode,
          ...(event ? { eventId: change.eventId, stage: change.stage } : {}),
        },
      },
      tx.audit,
    )
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
