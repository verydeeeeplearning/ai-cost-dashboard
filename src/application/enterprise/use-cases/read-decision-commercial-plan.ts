import { requireEnterpriseAccess } from '../access'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { readProviderInput } from '@/application/providers/provider-input-access'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { Observations, type ObservationDependencies } from './observations'
import type { RequestContext } from '@/application/platform/request-context'
import type { ObservationReadPorts } from '../ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'

export type CommercialContribution =
  { status: 'unknown'; reasonCode: string } | { amount: string; currency: string }
export function commercialContribution(
  fields: CommercialPlanFields,
  result: { status: 'unknown'; reasonCode: string } | { status: 'calculated'; scopeMargin: string },
): CommercialContribution {
  if (result.status === 'unknown')
    return { status: 'unknown' as const, reasonCode: result.reasonCode }
  if (!fields.cost.supportIncluded && fields.supportCost === null)
    return { status: 'unknown' as const, reasonCode: 'SUPPORT_COST_UNKNOWN' }
  return { amount: result.scopeMargin, currency: fields.currency }
}
export function commercialSensitivity(fields: CommercialPlanFields) {
  return ['0', '0.5', '1', '1.5', '2'].map((factor) => {
    const demand =
      fields.demand === null
        ? null
        : Decimal.parse(fields.demand).times(Decimal.parse(factor)).toString()
    const adjusted = { ...fields, demand }
    const result = evaluateCommercialPlan(adjusted)
    return { factor, demand, result, contribution: commercialContribution(adjusted, result) }
  })
}
export function commercialRevenueContribution(
  fields: CommercialPlanFields,
  preview: Awaited<ReturnType<Observations['commercialPreviewInSnapshot']>>,
): CommercialContribution {
  if (preview.revenue.status !== 'calculated')
    return { status: 'unknown', reasonCode: preview.revenue.reasonCode }
  if (preview.result.status !== 'calculated')
    return { status: 'unknown', reasonCode: preview.result.reasonCode }
  const contribution = commercialContribution(fields, preview.result)
  if (!('amount' in contribution)) return contribution
  return {
    amount: Decimal.parse(contribution.amount)
      .plus(Decimal.parse(preview.revenue.revenue))
      .minus(Decimal.parse(preview.result.expectedRevenue))
      .toString(),
    currency: fields.currency,
  }
}

export interface SyntheticRevenueBinding {
  readonly sourceRevisionId: string
  readonly mappingRevisionId: string
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly unit: CommercialPlanFields['unit']
  readonly period: CommercialPlanFields['period']
}
export interface DecisionCommercialDependencies extends ObservationDependencies {
  readonly requestNow?: () => Date
  readonly resolveSyntheticRevenueBinding?: (
    context: RequestContext,
    scope: EnterpriseScope,
    serviceId: string,
    tx: ObservationReadPorts,
    pin: {
      readonly planRevisionId: string
      readonly definitionRevisionId: string
      readonly unit: CommercialPlanFields['unit']
      readonly period: CommercialPlanFields['period']
    },
  ) => Promise<SyntheticRevenueBinding | null>
}
export class ReadDecisionCommercialPlan {
  private readonly observations: Observations
  constructor(private readonly deps: DecisionCommercialDependencies) {
    this.observations = new Observations(deps)
  }
  async execute(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      planRevisionId: string
      revenueRevisionId?: string
      recognitionPolicy: 'service_period' | 'cash_received'
    },
    purpose: 'read' | 'internal_report' = 'read',
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.planRevisionId, 'planRevisionId')
    if (input.revenueRevisionId) assertEnterpriseUuid(input.revenueRevisionId, 'revenueRevisionId')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.read(context, input, tx, purpose),
    )
    const next = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.read({ ...context, now: this.deps.requestNow?.() ?? new Date() }, input, tx, purpose),
    )
    if (canonicalJson(first) !== canonicalJson(next)) throw new PlatformError('STALE_REVISION')
    return next
  }
  private async read(
    context: RequestContext,
    input: Parameters<ReadDecisionCommercialPlan['execute']>[1],
    tx: ObservationReadPorts,
    purpose: 'read' | 'internal_report',
  ) {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
      references: [
        {
          kind: 'organization',
          dataKind: 'measurement',
          organizationId: input.scope.organizationId,
        },
        ...(input.revenueRevisionId
          ? [
              {
                kind: 'organization' as const,
                dataKind: 'billing' as const,
                organizationId: input.scope.organizationId,
              },
            ]
          : []),
      ],
    })
    const plan = await tx.observations.getRevision(
      input.scope,
      'commercial_plan',
      input.planRevisionId,
    )
    if (!plan || plan.recordKind !== 'commercial_plan') throw new PlatformError('NOT_FOUND')
    const preview = await this.observations.commercialPreviewInSnapshot(
      context,
      input.scope,
      input.planRevisionId,
      input.revenueRevisionId,
      input.recognitionPolicy,
      tx,
    )
    const head = await tx.observations.current(input.scope, 'commercial_plan', plan.entityId)
    const dataset = input.revenueRevisionId
      ? await tx.observations.getRevision(input.scope, 'revenue_dataset', input.revenueRevisionId)
      : null
    if (dataset && dataset.recordKind !== 'revenue_dataset') throw new PlatformError('NOT_FOUND')
    if (purpose === 'internal_report') {
      if (plan.fields.providerInput) {
        const fixed = await readProviderInput(
          tx,
          input.scope,
          plan.fields.providerInput,
          'internal_report',
          context.now.toISOString(),
        )
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
          references: fixed.references,
        })
      }
      if (dataset) {
        const imported = await tx.observations.getRevenueImport(input.scope, dataset.sourceImportId)
        if (!imported) throw new PlatformError('INTEGRITY_VIOLATION')
        const rights = await tx.observationRights.current(input.scope, imported.sourceRevisionId)
        if (
          !decideEnterpriseSourceUse(rights, 'read', context.now.toISOString()).allowed ||
          !decideEnterpriseSourceUse(rights, 'internal_report', context.now.toISOString()).allowed
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
    }
    const datasetHead = dataset
      ? await tx.observations.current(input.scope, 'revenue_dataset', dataset.entityId)
      : null
    const candidateBinding =
      (await this.deps.resolveSyntheticRevenueBinding?.(context, input.scope, plan.serviceId, tx, {
        planRevisionId: plan.id,
        definitionRevisionId: plan.definitionRevisionId,
        unit: plan.fields.unit,
        period: plan.fields.period,
      })) ?? null
    const binding =
      candidateBinding &&
      candidateBinding.serviceId === plan.serviceId &&
      candidateBinding.definitionRevisionId === plan.definitionRevisionId &&
      candidateBinding.unit === plan.fields.unit &&
      canonicalJson(candidateBinding.period) === canonicalJson(plan.fields.period)
        ? candidateBinding
        : null
    let feedReason: string | null = null
    try {
      requireEnterpriseAccess(actor, input.scope.organizationId, 'enterprise.write', [
        { kind: 'organization', organizationId: input.scope.organizationId, dataKind: 'billing' },
      ])
      if (!this.deps.capabilities.revenue) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      if (binding) {
        const rights = await tx.observationRights.current(input.scope, binding.sourceRevisionId)
        if (
          !['read', 'store', 'process', 'internal_report'].every(
            (purpose) =>
              decideEnterpriseSourceUse(rights, purpose as 'read', context.now.toISOString())
                .allowed,
          )
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
    } catch (error) {
      feedReason = error instanceof PlatformError ? error.code : 'VALIDATION_REQUIRED'
    }
    const freshPlan = head?.revision.id === plan.id
    return {
      scope: input.scope,
      plan: {
        revision: plan,
        currentRevisionId: head?.revision.id ?? null,
        currentGeneration: head?.generation ?? null,
      },
      preview,
      contribution: commercialContribution(plan.fields, preview.result),
      syntheticRevenueContribution: commercialRevenueContribution(plan.fields, preview),
      sensitivity: commercialSensitivity(plan.fields),
      revenue: dataset
        ? {
            revision: dataset,
            currentRevisionId: datasetHead?.revision.id ?? null,
            currentGeneration: datasetHead?.generation ?? null,
          }
        : null,
      recognitionPolicy: input.recognitionPolicy,
      syntheticDependency: true as const,
      feed: {
        allowed: Boolean(
          !feedReason &&
          binding &&
          freshPlan &&
          (!dataset || datasetHead?.revision.id === dataset.id),
        ),
        reasonCode:
          feedReason ??
          (!binding
            ? 'SYNTHETIC_FEED_UNAVAILABLE'
            : !freshPlan || (dataset && datasetHead?.revision.id !== dataset.id)
              ? 'STALE_REVISION'
              : null),
        choices: [
          { key: 'standard' as const, label: '기본 합성 거래' },
          { key: 'refund' as const, label: '별도 환불·credit을 반영한 합성 거래' },
        ],
      },
    }
  }
}
