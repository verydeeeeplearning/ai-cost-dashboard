import 'server-only'
import { createHash } from 'node:crypto'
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
import type { TcaLedgerCommands } from '@/application/tca/ledger-commands'

export const presentationTargetReadDiagnostics: {
  report?: (value: {
    kind: PresentationTarget['kind']
    ms: number
    fulfilled: boolean
    failureStack?: string
  }) => void
} = {}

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
      readonly tcaLedgers?: Pick<TcaLedgerCommands, 'read'>
    },
    private readonly batch?: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly create: (unitOfWork: EnterpriseUnitOfWork) => PresentationCaseTargetReader
    },
  ) {}

  async readMany(
    context: RequestContext,
    scope: EnterpriseScope,
    targets: readonly PresentationTarget[],
  ) {
    const read = async (reader: PresentationCaseTargetReader, selected = targets) => {
      const result: PromiseSettledResult<PresentationTargetView>[] = []
      for (const target of selected) {
        const started = performance.now()
        let fulfilled = false
        let failureStack: string | undefined
        try {
          result.push({ status: 'fulfilled', value: await reader.read(context, scope, target) })
          fulfilled = true
        } catch (reason) {
          result.push({ status: 'rejected', reason })
          if (presentationTargetReadDiagnostics.report && reason instanceof Error)
            failureStack = reason.stack
        } finally {
          presentationTargetReadDiagnostics.report?.({
            kind: target.kind,
            ms: performance.now() - started,
            fulfilled,
            ...(failureStack ? { failureStack } : {}),
          })
        }
      }
      return result
    }
    if (!this.batch?.unitOfWork.readGroup) return read(this)
    const independent = (target: PresentationTarget) =>
      target.kind === 'measurement' || target.kind === 'commercial_plan'
    const queryPlanKey = createHash('sha256')
      .update(
        JSON.stringify([
          scope,
          context.actor.kind === 'user' ? context.actor.userId : context.actor.kind,
          targets.filter((target) => !independent(target)),
        ]),
      )
      .digest('hex')
    const grouped = await this.batch.unitOfWork.readGroup(
      (group) =>
        read(
          this.batch!.create(group),
          targets.filter((target) => !independent(target)),
        ),
      { queryPlanKey },
    )
    const observed = await read(this, targets.filter(independent))
    let groupIndex = 0,
      observedIndex = 0
    return targets.map((target) =>
      independent(target) ? observed[observedIndex++]! : grouped[groupIndex++]!,
    )
  }

  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    target: PresentationTarget,
  ): Promise<PresentationTargetView> {
    if (
      this.batch?.unitOfWork.readGroup &&
      target.kind !== 'measurement' &&
      target.kind !== 'commercial_plan'
    ) {
      const [result] = await this.readMany(context, scope, [target])
      if (!result) throw new PlatformError('INTEGRITY_VIOLATION')
      if (result.status === 'rejected') throw result.reason
      return result.value
    }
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
      case 'tca_ledger': {
        if (!this.readers.tcaLedgers) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        const view = await this.readers.tcaLedgers.read(
          context,
          scope,
          target.entityId,
          target.revisionId,
        )
        return {
          ...result(view.revision, 'saved'),
          serviceId:
            view.boundary.target.type === 'service' ? view.boundary.target.serviceId : null,
        }
      }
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
        if (!('revision' in view) || !view.revision) throw new PlatformError('INTEGRITY_VIOLATION')
        return result(view.revision, 'recorded')
      }
    }
  }
}
