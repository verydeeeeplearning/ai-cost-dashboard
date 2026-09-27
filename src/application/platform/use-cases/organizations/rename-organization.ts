import type { OrganizationSummary } from '@/application/platform/dtos/me'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { renameOrganization } from '@/domain/platform/organizations/organization'
import { listOrganizationSummaries } from './list-organization-summaries'
import { requireOrganization } from './require-organization'
import { withIdentityTransaction } from './with-identity-transaction'

/** U11: 조직 행을 잠그고, 검증한 이름과 감사 기록을 함께 저장한다. */
export class RenameOrganization {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    name: string,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<OrganizationSummary> {
    return withIdentityTransaction(this.unitOfWork, transaction, async (tx) => {
      const organization = await requireOrganization(
        tx,
        context,
        organizationId,
        'organization.rename',
        true,
      )
      const changed = renameOrganization(organization, name)
      await tx.organizations.rename(organizationId, changed.name)
      await recordAuditEvent(
        context,
        { organizationId, action: 'organization.renamed', targetId: organizationId, details: {} },
        tx.audit,
      )
      const items = await listOrganizationSummaries(
        tx,
        context.actor.kind === 'user' ? context.actor.userId : '',
      )
      const summary = items.find((item) => item.id === organizationId)
      if (summary === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
      return summary
    })
  }
}
