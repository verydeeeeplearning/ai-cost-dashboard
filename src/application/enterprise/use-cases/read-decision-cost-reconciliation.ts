import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { reconcileDecisionServiceInputs } from '../decision-reconciled-inputs'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { ReadDecisionServiceInputs } from './read-decision-service-inputs'
import { decisionFactDataReferences } from '../decision-fact-access'

/** 고정 usage와 배부를 확인합니다. 수량 좌표는 원천 모집단을 그대로 유지합니다. */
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
    const { rows, result, unverifiedCoverage } = reconcileDecisionServiceInputs(inputs)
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
      quantityScope: 'source_usage_population' as const,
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
      warnings: [
        ...inputs.warnings,
        ...(result.groups.some((g) => g.reasons.includes('EXPLICIT_QUANTITY_COVERAGE_NOT_STORED'))
          ? ['EXPLICIT_QUANTITY_COVERAGE_NOT_STORED']
          : []),
        ...(unverifiedCoverage.size ? ['COVERAGE_USAGE_UNVERIFIED'] : []),
      ],
    }
  }
}
