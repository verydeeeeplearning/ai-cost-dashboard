import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  ReadDecisionCommercialPlan,
  type DecisionCommercialDependencies,
} from './read-decision-commercial-plan'
import { enterpriseDerivedCsv, type EnterpriseDerivedCsvPin } from '../enterprise-derived-csv'
export type ReadCommercialCsvInput = Parameters<ReadDecisionCommercialPlan['execute']>[1] & {
  readonly expectedPlanHash: string
  readonly expectedRevenueHash?: string
}
export class ReadCommercialCsv {
  constructor(private readonly deps: DecisionCommercialDependencies) {}
  async execute(context: RequestContext, input: ReadCommercialCsvInput) {
    if (
      !/^[a-f0-9]{64}$/.test(input.expectedPlanHash) ||
      Boolean(input.revenueRevisionId) !== Boolean(input.expectedRevenueHash) ||
      (input.expectedRevenueHash && !/^[a-f0-9]{64}$/.test(input.expectedRevenueHash))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const view = await new ReadDecisionCommercialPlan(this.deps).execute(
      context,
      input,
      'internal_report',
    )
    const plan = view.plan.revision,
      revenue = view.revenue?.revision ?? null
    if (
      plan.payloadHash !== input.expectedPlanHash ||
      (revenue && revenue.payloadHash !== input.expectedRevenueHash)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const pins: EnterpriseDerivedCsvPin[] = [
      { kind: 'commercial_plan', id: plan.id, payloadHash: plan.payloadHash },
      ...(revenue
        ? [{ kind: 'revenue_dataset', id: revenue.id, payloadHash: revenue.payloadHash }]
        : []),
    ]
    const content = enterpriseDerivedCsv({
      scope: input.scope,
      view: 'commercial',
      pins,
      syntheticDependency: view.syntheticDependency,
      fields: [
        ['recognitionPolicy', view.recognitionPolicy],
        ['period', plan.fields.period],
        ['currency', plan.fields.currency],
        ['billingUnit', plan.fields.unit],
        ['plan', plan],
        ['assumedEconomics', view.preview.result],
        ['assumedContribution', view.contribution],
        ['syntheticRevenueContribution', view.syntheticRevenueContribution],
        ['sensitivity', view.sensitivity],
        ['revenue', revenue],
        ['revenueSummary', view.preview.revenue],
      ],
    })
    const contentHash = await this.deps.hasher.sha256Hex(content)
    const current = await new ReadDecisionCommercialPlan(this.deps).execute(
      { ...context, now: this.deps.requestNow?.() ?? new Date() },
      input,
      'internal_report',
    )
    if (canonicalJson(view) !== canonicalJson(current)) throw new PlatformError('STALE_REVISION')
    return {
      scope: input.scope,
      pins,
      syntheticDependency: view.syntheticDependency,
      content,
      contentHash,
      fileName: `commercial-${plan.id}.csv`,
      fingerprint: plan.payloadHash,
    }
  }
}
