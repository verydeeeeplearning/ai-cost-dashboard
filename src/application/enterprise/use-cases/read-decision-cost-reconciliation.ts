import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  reconcileDecisionCosts,
  type DecisionCostReconciliationRow,
} from '@/domain/enterprise/decision-cost-reconciliation'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import { decisionFactDataReferences } from '../decision-fact-access'

/** 현재 fact v1에는 수량 범위가 없습니다. 원천 reader가 확인하지 않은 범위는 만들지 않습니다. */
export class ReadDecisionCostReconciliation {
  constructor(
    private readonly deps: { readonly unitOfWork: EnterpriseUnitOfWork; readonly hasher: Hasher },
  ) {}
  async execute(
    context: RequestContext,
    input: Parameters<ReadDecisionServiceInputs['execute']>[1],
  ) {
    const selected = {
      ...structuredClone(input),
      scope: { ...input.scope, organizationId: input.scope.organizationId.toLowerCase() },
      serviceId: input.serviceId.toLowerCase(),
    }
    const inputs = await new ReadDecisionServiceInputs(this.deps).execute(context, selected)
    const rows: DecisionCostReconciliationRow[] = inputs.entries.flatMap((entry) => {
      const fact = entry.fact
      if (
        entry.state !== 'current' ||
        !fact ||
        fact.kind !== 'billing' ||
        !entry.capturedId ||
        entry.issues.length ||
        !entry.allocation ||
        !['mapped', 'partially_mapped'].includes(entry.allocation.status)
      )
        return []
      const target = entry.allocation.allocations.find(
        (a) =>
          a.serviceId === inputs.service.id && a.serviceRevisionId === inputs.service.revisionId,
      )
      if (!target || target.value === null) return []
      return [
        {
          id: entry.capturedId,
          organizationId: fact.organizationId,
          dataMode: fact.dataMode,
          sourceId: fact.sourceId,
          sourceRevision: fact.sourceRevision,
          sourceHash: fact.payloadHash,
          serviceKey: fact.serviceKey,
          economicEventKey: fact.data.economicEventKey,
          period: fact.effectivePeriod,
          amount: target.value,
          currency: fact.data.currency,
          recognitionBasis: fact.data.recognitionBasis,
          chargeType: fact.data.chargeType,
          estimated: fact.data.estimated,
          coverage: null,
        },
      ]
    })
    const reconciled = reconcileDecisionCosts(rows)
    const result = {
      ...reconciled,
      groups: reconciled.groups.map((group) => ({
        ...group,
        knownAmount: null,
        remainingEstimateAmount: null,
        replacedEstimateAmount: null,
        confirmedAmount: null,
        ambiguous: true,
        reasons: [...new Set([...group.reasons, 'EXPLICIT_QUANTITY_COVERAGE_NOT_STORED'])],
      })),
    }
    const inputHash = await this.deps.hasher.sha256Hex(
      canonicalJson({
        policyVersion: result.policyVersion,
        inputManifestHash: inputs.inputManifestHash,
        rows,
      }),
    )
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: selected.scope.organizationId,
        action: 'enterprise.read',
        references: decisionFactDataReferences(selected.scope, [
          ...inputs.entries.flatMap((e) => e.kinds),
          ...inputs.dependencies.map((d) => d.fact.kind),
        ]),
      })
      const service = await tx.services.getById(selected.scope, selected.serviceId)
      if (service?.currentRevisionId !== inputs.service.revisionId)
        throw new PlatformError('STALE_REVISION')
    })
    return {
      format: 'ai-cost-dashboard/decision-cost-reconciliation' as const,
      version: 1 as const,
      ...selected.scope,
      service: inputs.service,
      period: inputs.period,
      syntheticDependency: inputs.syntheticDependency,
      persisted: false as const,
      amountScope: 'selected_service_allocation' as const,
      inputHash,
      inputManifestHash: inputs.inputManifestHash,
      ...result,
      sourceAllocations: inputs.entries
        .filter((e) => rows.some((r) => r.id === e.capturedId))
        .map((e) => ({
          capturedId: e.capturedId,
          sourceAmount: e.fact?.kind === 'billing' ? e.fact.data.amount : null,
          mapping: e.mapping,
          allocation: e.allocation,
        })),
      unresolvedInputs: inputs.entries
        .filter((e) => e.state !== 'current' || e.issues.length > 0)
        .map((e) => ({ capturedId: e.capturedId, state: e.state, issues: e.issues })),
      warnings: [...inputs.warnings, 'EXPLICIT_QUANTITY_COVERAGE_NOT_STORED'],
    }
  }
}
