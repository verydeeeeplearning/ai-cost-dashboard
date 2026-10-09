import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ProviderOfferingDependencies } from './provider-offerings'

/** 감사 실패는 동일 transaction 전체를 rollback한다. */
export const recordProviderAudit: ProviderOfferingDependencies['recordProviderAudit'] = async (
  tx,
  context,
  event,
) => {
  try {
    await recordAuditEvent(
      context,
      {
        organizationId: event.organizationId,
        action: event.action,
        targetId: event.offeringId,
        beforeRevisionId: event.beforeRevisionId,
        afterRevisionId: event.afterRevisionId,
        details: event.details,
      },
      tx.audit,
    )
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
