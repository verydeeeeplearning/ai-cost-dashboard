import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertOrganizationalUnitReference,
  type OrganizationalUnitReference,
} from '@/domain/enterprise/organizational-unit-reference'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'

export class RegisterOrganizationalUnitReference {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}

  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: Pick<OrganizationalUnitReference, 'id' | 'key' | 'name' | 'referenceVersion'>
    },
  ): Promise<OrganizationalUnitReference> {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'services')
    return this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      if (!tx.organizationalUnits) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
      const value: OrganizationalUnitReference = {
        ...input.scope,
        ...input.fields,
        createdBy: actor.userId,
        createdAt: context.now.toISOString(),
      }
      assertOrganizationalUnitReference(value)
      const identical = (saved: OrganizationalUnitReference) => {
        if (
          saved.key !== value.key ||
          saved.name !== value.name ||
          saved.referenceVersion !== value.referenceVersion
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        return saved
      }
      const prior = await tx.organizationalUnits.getById(input.scope, value.id)
      if (prior) return identical(prior)
      if (!(await tx.organizationalUnits.insert(value))) {
        const saved = await tx.organizationalUnits.getById(input.scope, value.id)
        if (!saved) throw new PlatformError('INTEGRITY_VIOLATION')
        return identical(saved)
      }
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: value.organizationId,
          action: 'enterprise.organizational_unit.registered',
          targetId: value.id,
          details: { dataMode: value.dataMode },
        },
        tx.audit,
      )
      return value
    })
  }
}
