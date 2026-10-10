import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import {
  calculateDecisionServiceCosts,
  type DecisionServiceCostSelection,
} from '../decision-service-costs'
import { decisionFactDataReferences } from '../decision-fact-access'

export class ReadDecisionServiceCosts {
  constructor(
    private readonly deps: { readonly unitOfWork: EnterpriseUnitOfWork; readonly hasher: Hasher },
  ) {}
  async execute(
    context: RequestContext,
    input: Parameters<ReadDecisionServiceInputs['execute']>[1] & DecisionServiceCostSelection,
  ) {
    const selected = structuredClone(input)
    const inputs = await new ReadDecisionServiceInputs(this.deps).execute(context, {
      ...selected,
      periodBasis: selected.recognitionBasis === 'nominal_cash' ? 'cash' : 'service',
    })
    const result = await calculateDecisionServiceCosts(
      inputs,
      {
        currency: selected.currency,
        recognitionBasis: selected.recognitionBasis,
      },
      context,
      this.deps.hasher,
    )
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: selected.scope.organizationId,
        action: 'enterprise.read',
        references: decisionFactDataReferences(selected.scope, [
          ...inputs.entries.flatMap((entry) => entry.kinds),
          ...inputs.dependencies.map((row) => row.fact.kind),
        ]),
      })
      const service = await tx.services.getById(selected.scope, selected.serviceId)
      if (service?.currentRevisionId !== inputs.service.revisionId)
        throw new PlatformError('STALE_REVISION')
    })
    return result.view
  }
}
