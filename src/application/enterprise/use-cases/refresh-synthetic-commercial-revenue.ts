import { canonicalJson } from '@/application/mappers/canonical-json'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { Observations } from './observations'
import type { DecisionCommercialDependencies } from './read-decision-commercial-plan'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import type { RevenueRow } from '@/domain/enterprise/revenue-dataset'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseWriterEnabled } from '../capabilities'

/** 고정 합성 거래를 선택하고 기존 매출 검증·저장 경로를 재사용합니다. */
export function syntheticCommercialRevenue(
  fields: CommercialPlanFields,
  key: 'standard' | 'refund',
  recognitionPolicy: 'service_period' | 'cash_received' = 'service_period',
): RevenueRow[] {
  return [
    {
      transactionKey: 'synthetic-commercial-sale-1',
      transactionAt: fields.period.start,
      servicePeriod: fields.period,
      currency: fields.currency,
      unit: fields.unit,
      quantity: '80',
      gross: '4000',
      discount: '0',
      refund: '0',
      recognized: '4000',
      recognitionPolicy,
    },
    {
      transactionKey: 'synthetic-commercial-sale-2',
      transactionAt: fields.period.start,
      servicePeriod: fields.period,
      currency: fields.currency,
      unit: fields.unit,
      quantity: '20',
      gross: '1000',
      discount: key === 'refund' ? '100' : '0',
      refund: key === 'refund' ? '200' : '0',
      recognized: key === 'refund' ? '700' : '1000',
      recognitionPolicy,
    },
  ]
}
export class RefreshSyntheticCommercialRevenue {
  constructor(private readonly deps: DecisionCommercialDependencies) {}
  async authorizeReplay(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      planRevisionId: string
      feedKey: 'standard' | 'refund'
      recognitionPolicy?: 'service_period' | 'cash_received'
      datasetId?: string
      expectedRevisionId: string | null
      expectedGeneration: number
    },
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'revenue')
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.planRevisionId, 'planRevisionId')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (input.datasetId) assertEnterpriseUuid(input.datasetId, 'datasetId')
    if (input.expectedRevisionId)
      assertEnterpriseUuid(input.expectedRevisionId, 'expectedRevisionId')
    await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: [
        { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'billing' },
        {
          kind: 'organization',
          organizationId: input.scope.organizationId,
          dataKind: 'measurement',
        },
      ],
    })
    const plan = await tx.observations.getRevision(
      input.scope,
      'commercial_plan',
      input.planRevisionId,
    )
    if (!plan || plan.recordKind !== 'commercial_plan') throw new PlatformError('NOT_FOUND')
    const binding = await this.deps.resolveSyntheticRevenueBinding?.(
      context,
      input.scope,
      plan.serviceId,
      tx,
      {
        planRevisionId: plan.id,
        definitionRevisionId: plan.definitionRevisionId,
        unit: plan.fields.unit,
        period: plan.fields.period,
      },
    )
    if (
      !binding ||
      binding.serviceId !== plan.serviceId ||
      binding.definitionRevisionId !== plan.definitionRevisionId ||
      binding.unit !== plan.fields.unit ||
      canonicalJson(binding.period) !== canonicalJson(plan.fields.period)
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const rights = await tx.observationRights.current(input.scope, binding.sourceRevisionId)
    if (
      !['read', 'store', 'process', 'internal_report'].every(
        (purpose) =>
          decideEnterpriseSourceUse(rights, purpose as 'read', context.now.toISOString()).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await new Observations(this.deps).commercialPreviewInSnapshot(
      context,
      input.scope,
      plan.id,
      undefined,
      'service_period',
      tx,
    )
    if (!tx.observations.lockCurrent) throw new PlatformError('VALIDATION_REQUIRED')
    const head = await tx.observations.lockCurrent(input.scope, 'commercial_plan', plan.entityId)
    if (head?.revision.id !== plan.id) throw new PlatformError('STALE_REVISION')
    return { plan, binding }
  }
  async execute(
    context: RequestContext,
    input: Parameters<RefreshSyntheticCommercialRevenue['authorizeReplay']>[1],
    tx: ObservationTransactionalPorts,
  ) {
    const { plan, binding } = await this.authorizeReplay(context, input, tx)
    if (input.datasetId) {
      const current = await tx.observations.current(input.scope, 'revenue_dataset', input.datasetId)
      if (
        !current ||
        current.revision.recordKind !== 'revenue_dataset' ||
        current.revision.id !== input.expectedRevisionId ||
        current.generation !== input.expectedGeneration ||
        current.revision.serviceId !== plan.serviceId ||
        current.revision.definitionRevisionId !== plan.definitionRevisionId ||
        current.revision.segmentRevisionId !== plan.segmentRevisionId
      )
        throw new PlatformError('STALE_REVISION')
    } else if (input.expectedRevisionId !== null || input.expectedGeneration !== 0)
      throw new PlatformError('MALFORMED_REQUEST')
    const observations = new Observations(this.deps)
    const refreshId = this.deps.ids.next()
    const imported = await observations.previewRevenue(
      context,
      {
        scope: input.scope,
        fields: {
          serviceId: plan.serviceId,
          definitionRevisionId: plan.definitionRevisionId,
          segmentRevisionId: plan.segmentRevisionId,
          sourceRevisionId: binding.sourceRevisionId,
          mappingRevisionId: binding.mappingRevisionId,
          period: plan.fields.period,
          parserVersion: 'enterprise-revenue-json/1',
          completeness: 'complete',
          missingScope: null,
          datumBasis: 'assumed',
          syntheticDependency: true,
        },
        sourceText: JSON.stringify(
          syntheticCommercialRevenue(
            plan.fields,
            input.feedKey,
            input.recognitionPolicy ?? 'service_period',
          ).map((row) => ({
            ...row,
            transactionKey: `${row.transactionKey}:${refreshId}`,
          })),
        ),
      },
      tx,
    )
    if (!imported) throw new PlatformError('INTEGRITY_VIOLATION')
    const validated = await observations.validateRevenue(
      context,
      input.scope,
      imported.id,
      imported.generation,
      tx,
    )
    if (!validated?.validationHash) throw new PlatformError('VALIDATION_REQUIRED')
    return observations.confirmRevenue(
      context,
      {
        ...input,
        importId: validated.id,
        expectedImportGeneration: validated.generation,
        validationHash: validated.validationHash,
      },
      tx,
    )
  }
}
