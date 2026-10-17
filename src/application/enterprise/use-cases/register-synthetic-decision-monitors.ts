import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  DecisionMonitorRegistrationUnitOfWork,
  SyntheticDecisionMonitorFeed,
  DecisionMonitorRegistrationTransaction,
} from '../ports/decision-monitor-registration'
export class RegisterSyntheticDecisionMonitors {
  constructor(
    private readonly deps: {
      unitOfWork: DecisionMonitorRegistrationUnitOfWork
      feed: SyntheticDecisionMonitorFeed
      capabilities: EnterpriseCapabilities
    },
  ) {}
  async authorizeReplay(
    c: RequestContext,
    input: { scope: EnterpriseScope; feedId: string },
    tx: DecisionMonitorRegistrationTransaction,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    assertEnterpriseScope(input.scope)
    if (input.scope.dataMode !== 'demo' || !tx.requireRegistered)
      throw new PlatformError('VALIDATION_BLOCKED')
    await tx.requireCurrentAccess(c, input.scope)
    const specifications = await this.deps.feed.get(input.scope, input.feedId)
    if (!specifications.length) throw new PlatformError('NOT_FOUND')
    for (const specification of specifications) await tx.requireRegistered(c, specification)
  }
  async register(
    c: RequestContext,
    input: { scope: EnterpriseScope; feedId: string },
    transaction?: DecisionMonitorRegistrationTransaction,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    assertEnterpriseScope(input.scope)
    if (input.scope.dataMode !== 'demo' || !/^[a-z0-9][a-z0-9._/-]{0,127}$/.test(input.feedId))
      throw new PlatformError('VALIDATION_BLOCKED')
    const work = async (tx: DecisionMonitorRegistrationTransaction) => {
      await tx.requireCurrentAccess(c, input.scope)
      const specifications = await this.deps.feed.get(input.scope, input.feedId)
      if (
        specifications.length === 0 ||
        specifications.length > 99 ||
        new Set(specifications.map((s) => s.id)).size !== specifications.length
      )
        throw new PlatformError('VALIDATION_FAILED')
      const saved = []
      for (const specification of specifications) {
        if (
          specification.organizationId !== input.scope.organizationId ||
          specification.dataMode !== 'demo'
        )
          throw new PlatformError('NOT_FOUND')
        saved.push(await tx.register(c, specification))
      }
      await tx.requireCurrentAccess(c, input.scope)
      return saved
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
