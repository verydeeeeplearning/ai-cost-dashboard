import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { BusinessServices } from '@/application/enterprise/use-cases/services'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { Observations } from '@/application/enterprise/use-cases/observations'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type {
  PresentationCaseAccess,
  PresentationCaseTargetReader,
} from '@/application/enterprise/ports/presentation-case-catalog'
import type {
  PresentationTarget,
  PresentationTargetView,
} from '@/application/enterprise/dtos/presentation-cases'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'

export function createPresentationCaseAccess(
  unitOfWork: Pick<EnterpriseUnitOfWork, 'readSnapshot'>,
): PresentationCaseAccess {
  return {
    async requireRead(context, scope) {
      await unitOfWork.readSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.read',
        })
      })
    },
  }
}

export class ExistingPresentationTargetReader implements PresentationCaseTargetReader {
  constructor(
    private readonly readers: {
      readonly services: Pick<BusinessServices, 'read'>
      readonly decisions: Pick<EnterpriseDecisions, 'read'>
      readonly investments: Pick<EnterpriseInvestments, 'read'>
      readonly observations: Pick<Observations, 'read' | 'readMeasurement'>
    },
  ) {}

  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    target: PresentationTarget,
  ): Promise<PresentationTargetView> {
    const result = (
      revision: EnterpriseScope & { readonly entityId: string; readonly id: string },
      state: string,
    ): PresentationTargetView => ({
      organizationId: revision.organizationId,
      dataMode: revision.dataMode,
      kind: target.kind,
      entityId: revision.entityId,
      revisionId: revision.id,
      state,
    })
    switch (target.kind) {
      case 'service': {
        const view = await this.readers.services.read(context, {
          scope,
          serviceId: target.entityId,
          revisionId: target.revisionId,
        })
        return result(view.revision, view.revision.lifecycleState)
      }
      case 'decision': {
        const view = await this.readers.decisions.read(context, {
          scope,
          caseId: target.entityId,
          revisionId: target.revisionId,
        })
        return result(view.revision, view.revision.state)
      }
      case 'resource':
      case 'contract':
      case 'portfolio': {
        const view = await this.readers.investments.read(
          context,
          {
            scope,
            entityId: target.entityId,
            revisionId: target.revisionId,
          },
          target.kind,
        )
        return result(view.revision, 'status' in view.revision ? view.revision.status : 'saved')
      }
      case 'commercial_plan': {
        const view = await this.readers.observations.read(context, {
          scope,
          recordKind: 'commercial_plan',
          entityId: target.entityId,
          revisionId: target.revisionId,
        })
        if (view.revision.recordKind !== 'commercial_plan')
          throw new PlatformError('INTEGRITY_VIOLATION')
        return result(view.revision, 'saved')
      }
      case 'measurement': {
        const view = await this.readers.observations.readMeasurement(
          context,
          scope,
          target.revisionId,
          'dataset',
        )
        if (!('revision' in view)) throw new PlatformError('INTEGRITY_VIOLATION')
        return result(view.revision, 'recorded')
      }
    }
  }
}
