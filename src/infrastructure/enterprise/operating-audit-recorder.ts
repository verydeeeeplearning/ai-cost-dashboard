import 'server-only'
import type { OperatingAuditRecorder } from '@/application/enterprise/ports/operating-unit-of-work'
import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import { PlatformError } from '@/application/platform/platform-errors'

/** Use one registered event mapping; a failed callback rolls back the whole transaction. */
export const recordEnterpriseOperatingAudit: OperatingAuditRecorder = async (
  context,
  change,
  tx,
) => {
  try {
    await recordOperatingAudit(context, change, tx)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
