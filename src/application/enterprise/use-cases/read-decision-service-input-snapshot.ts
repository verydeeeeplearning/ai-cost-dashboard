import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseUnitOfWork, EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'

export class ReadDecisionServiceInputSnapshot {
  constructor(
    private readonly unitOfWork: EnterpriseUnitOfWork,
    private readonly hasher: Hasher,
  ) {}
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly serviceId: string
      readonly ledgerRevisionId: string
    },
  ) {
    const fixed = structuredClone(input)
    assertEnterpriseScope(fixed.scope)
    assertEnterpriseUuid(fixed.serviceId)
    assertEnterpriseUuid(fixed.ledgerRevisionId)
    const access = {
      actor: context.actor,
      organizationId: fixed.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const read = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess(access)
      if (!tx.inputSnapshots) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const ledger = await tx.costLedgers.getLedgerRevision(fixed.scope, fixed.ledgerRevisionId)
      if (!ledger) throw new PlatformError('NOT_FOUND')
      const boundary = await tx.costLedgers.getBoundaryRevision(
        fixed.scope,
        ledger.boundaryRevisionId,
      )
      if (
        !boundary ||
        boundary.target.type !== 'service' ||
        boundary.target.serviceId !== fixed.serviceId
      )
        throw new PlatformError('NOT_FOUND')
      await requireTcaLedgerReadAccess(tx, context, boundary, ledger, this.hasher)
      const snapshot = await tx.inputSnapshots.getByLedger(fixed.scope, fixed.ledgerRevisionId)
      if (snapshot)
        await tx.currentAccess.requireReadAccess({
          ...access,
          references: await tx.inputSnapshots.requiredReferences(snapshot),
        })
      return snapshot
    }
    const snapshot = await this.unitOfWork.readSnapshot(read)
    await this.unitOfWork.readSnapshot(read)
    return snapshot
      ? { status: 'stored' as const, context: fixed.scope, snapshot, persisted: false as const }
      : {
          status: 'not_stored' as const,
          context: fixed.scope,
          snapshot: null,
          coverage: 'unknown' as const,
          persisted: false as const,
        }
  }
}
