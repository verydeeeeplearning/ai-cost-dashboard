import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { readProviderInput } from '@/application/providers/provider-input-access'
import {
  assertProviderCostLine,
  providerCommercialCost,
  readProviderInputRef,
} from '@/domain/providers/provider-input-consumption'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { ServiceCommercialPlanRevision } from '@/domain/enterprise/service-commercial-plan'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { DrizzleProviderOfferingRepository } from './provider-offering-repository'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import type { PlatformDatabase } from './platform-database'
import { readFixedTcaFxReference } from './tca-fixed-fx-reference'

export type ProviderConsumerPurpose = 'integrity' | 'read' | 'process' | 'internal_report'
export class DrizzleProviderInputReader {
  constructor(private readonly db: PlatformDatabase) {}
  private ports() {
    return {
      providerOfferings: new DrizzleProviderOfferingRepository(this.db),
      evidence: new DrizzleEnterpriseEvidenceRepository(this.db),
    }
  }
  async validateLines(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
    purpose: ProviderConsumerPurpose,
    at: string,
  ): Promise<readonly EnterpriseDataReference[]> {
    const references: EnterpriseDataReference[] = []
    for (const line of lines) {
      let ref
      try {
        ref = readProviderInputRef(line.tags)
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      if (!ref) continue
      const fixed = await readProviderInput(this.ports(), boundary, ref, purpose, at)
      try {
        assertProviderCostLine(line, fixed.input, fixed.price)
        if (line.fx) {
          const fx = await readFixedTcaFxReference(this.db, boundary, line.fx.revisionId)
          if (
            !fx ||
            fx.scope !== 'public' ||
            boundary.fxPolicyRevisionId !== fx.revisionId ||
            line.fx.fromCurrency !== fixed.input.priceSubtotal.currency ||
            line.fx.fromCurrency !== fx.from ||
            line.fx.toCurrency !== boundary.reportingCurrency ||
            line.fx.toCurrency !== fx.to ||
            line.fx.rate !== fx.rate ||
            Date.parse(fx.createdAt) > Date.parse(boundary.createdAt)
          )
            throw new Error('fixed provider FX')
        } else if (
          boundary.reportingCurrency !== fixed.input.priceSubtotal.currency ||
          boundary.fxPolicyRevisionId !== null
        )
          throw new Error('provider FX required')
        if (
          boundary.id !== line.boundaryRevisionId ||
          boundary.period.timeZone !== line.servicePeriod.timeZone ||
          Date.parse(boundary.period.start) !== Date.parse(line.servicePeriod.start) ||
          Date.parse(boundary.period.end) !== Date.parse(line.servicePeriod.end) ||
          line.economicEventId !== fixed.input.entityId ||
          !boundary.expectedInputs.some(
            (v) => v.key === line.sourceLineKey && v.categoryId === line.categoryId,
          ) ||
          !boundary.categoryScope.some(
            (v) =>
              v.categoryId === line.categoryId &&
              v.status === 'included' &&
              v.ownerRole === line.ownerRole,
          )
        )
          throw new Error('fixed consumer period')
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      references.push(...fixed.references)
    }
    return references
  }
  async validateCommercial(
    scope: EnterpriseScope,
    plan: Pick<ServiceCommercialPlanRevision, 'fields' | 'syntheticDependency'>,
    purpose: ProviderConsumerPurpose,
    at: string,
  ) {
    const ref = plan.fields.providerInput
    if (!ref) return []
    const fixed = await readProviderInput(this.ports(), scope, ref, purpose, at)
    try {
      if (
        !plan.syntheticDependency ||
        canonicalJson(
          providerCommercialCost(plan.fields, fixed.input, fixed.price, fixed.offering),
        ) !== canonicalJson(plan.fields)
      )
        throw new Error('fixed commercial cost')
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return fixed.references
  }
}
