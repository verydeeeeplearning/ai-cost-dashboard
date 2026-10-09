import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterprisePeriod,
} from '@/domain/enterprise/context'
import {
  compareBillingRecords,
  billingJoinedScope,
  explainBillingVariance,
} from '@/domain/enterprise/billing-scope-comparison'
import type {
  BillingScopeReadUnitOfWork,
  BillingScopeSelection,
} from '../ports/billing-scope-reader'
import type { BillingScopeComparisonDto } from '../dtos/billing-scope-comparison'

export class CompareBillingScope {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: BillingScopeReadUnitOfWork
      readonly hasher: Hasher
    },
  ) {}
  async execute(
    context: RequestContext,
    selection: BillingScopeSelection,
    expectedFingerprint?: string,
  ): Promise<BillingScopeComparisonDto> {
    assertEnterpriseScope(selection)
    assertEnterpriseUuid(selection.serviceId, 'serviceId')
    assertEnterpriseUuid(selection.mappingRevisionId, 'mappingRevisionId')
    assertEnterprisePeriod(selection.period)
    if (
      !['reported_cost', 'invoiced_cost', 'usage_estimate'].includes(selection.costKind) ||
      !['cost_only', 'cost_outcome_value'].includes(selection.join) ||
      !selection.provider.trim() ||
      !selection.externalAccountId.trim()
    )
      throw new PlatformError('VALIDATION_FAILED')
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const references = [
        {
          kind: 'organization' as const,
          organizationId: selection.organizationId,
          dataKind: 'billing' as const,
        },
        ...(selection.join === 'cost_outcome_value'
          ? [
              {
                kind: 'organization' as const,
                organizationId: selection.organizationId,
                dataKind: 'measurement' as const,
              },
              {
                kind: 'organization' as const,
                organizationId: selection.organizationId,
                dataKind: 'value' as const,
              },
            ]
          : []),
        ...tx.billingScope.requiredReadReferences(selection),
      ]
      const request = {
        actor: context.actor,
        organizationId: selection.organizationId,
        action: 'enterprise.read' as const,
        references,
      }
      await tx.currentAccess.requireReadAccess(request)
      const snapshot = await tx.billingScope.read(selection, context)
      if (!snapshot) throw new PlatformError('NOT_FOUND')
      if (
        snapshot.plan.organizationId !== selection.organizationId ||
        snapshot.plan.dataMode !== selection.dataMode ||
        snapshot.plan.serviceId !== selection.serviceId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        Date.parse(snapshot.plan.period.start) !== Date.parse(selection.period.start) ||
        Date.parse(snapshot.plan.period.end) !== Date.parse(selection.period.end) ||
        snapshot.plan.period.timeZone !== selection.period.timeZone
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (
        snapshot.records.some(
          (record) =>
            record.mapping !== null &&
            record.mapping.mappingRevisionId !== selection.mappingRevisionId,
        )
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        snapshot.records.some(
          (record) =>
            record.mapping !== null && record.mapping.organizationId !== selection.organizationId,
        )
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const costComparison = compareBillingRecords(
        snapshot.plan,
        snapshot.records,
        selection.costKind,
        snapshot.coverageComplete,
      )
      const joinedScope =
        selection.join === 'cost_only'
          ? { status: 'unknown' as const, reasonCode: 'OUTCOME_VALUE_NOT_SELECTED' }
          : billingJoinedScope(snapshot.plan, snapshot.outcome, snapshot.values)
      const variance =
        costComparison.status === 'calculated' && snapshot.counterfactual
          ? explainBillingVariance(snapshot.plan, costComparison.actual, snapshot.counterfactual)
          : {
              status: 'unknown' as const,
              reasonCode:
                costComparison.status === 'unknown'
                  ? costComparison.reasonCode
                  : 'COUNTERFACTUAL_MISSING',
            }
      const realizedRoi = {
        status: 'unknown' as const,
        reasonCode:
          costComparison.status === 'unknown'
            ? costComparison.reasonCode
            : joinedScope.status === 'unknown'
              ? joinedScope.reasonCode
              : 'ECONOMIC_EVALUATION_REQUIRED',
        ratio: null,
      }
      const dataFingerprint = await this.dependencies.hasher.sha256Hex(
        canonicalJson({ selection, snapshot }),
      )
      if (expectedFingerprint !== undefined && expectedFingerprint !== dataFingerprint)
        throw new PlatformError('REVISION_CONFLICT')
      const dto: BillingScopeComparisonDto = {
        dataFingerprint,
        ...(snapshot.lineage ? { lineage: snapshot.lineage } : {}),
        sourceMode:
          selection.dataMode === 'demo' || snapshot.syntheticDependency
            ? 'synthetic'
            : 'customer_input',
        records: snapshot.records,
        headImportIds: snapshot.headImportIds,
        costComparison,
        joinedScope,
        variance,
        realizedRoi,
        saving: null,
      }
      return { dto, request }
    })
    await this.dependencies.unitOfWork.revalidateReadAccess(result.request, selection)
    return result.dto
  }
}
