import 'server-only'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { PublicElectricityCostAccess } from '@/application/enterprise/ports/public-electricity-cost-access'
import {
  readPublicElectricityFixedInputs,
  type PublicElectricityReferencePolicy,
} from '@/application/enterprise/public-electricity-fixed-inputs'
import { readElectricityProof } from '@/application/enterprise/public-electricity-proof'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { publicElectricityProfileCodec } from '@/infrastructure/persistence/public-electricity-profile-schema'
import {
  historicalKepcoReference,
  historicalKepcoTariff,
} from './historical-kepco-public-reference'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import { syntheticCompanyElectricityProfile } from './synthetic-company-electricity-policy'

export function historicalElectricityReferencePolicy(): PublicElectricityReferencePolicy {
  const source = historicalKepcoReference()
  return {
    fixed: {
      revisionId: source.revisionId,
      itemId: source.itemId,
      normalizedHash: source.normalizedHash,
    },
    sourceMarker: publishedPublicEconomicSourceMarker(source.revisionId, source.normalizedHash),
    rawBytesHash: source.rawBytesHash,
    reference: historicalKepcoTariff(),
  }
}
export function createPublicElectricityCostAccess(
  tx: EnterpriseReadPorts,
): PublicElectricityCostAccess {
  return {
    async requireAccess(c, boundary, lines, purpose) {
      for (const line of lines) {
        const proof = readElectricityProof(line.tags)
        if (!proof) continue
        const profileRef = line.evidence.find((e) => e.revisionId === proof.profile.evidenceId),
          tariffRef = line.evidence.find((e) => e.revisionId === proof.tariff.evidenceId)
        if (!profileRef || !tariffRef || line.evidence.length !== 2)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const fixed = await readPublicElectricityFixedInputs(
          c,
          boundary,
          {
            profile: { ref: profileRef, evidenceHash: proof.profile.evidenceHash },
            tariff: { ref: tariffRef, evidenceHash: proof.tariff.evidenceHash },
          },
          tx,
          { policy: historicalElectricityReferencePolicy(), codec: publicElectricityProfileCodec },
          purpose,
        )
        const body = fixed.profile
        const expected = syntheticCompanyElectricityProfile({
          organizationId: body.organizationId,
          dataMode: body.dataMode,
          caseId: body.caseId,
          caseRevisionId: body.caseRevisionId,
          evaluationRunId: body.evaluationRunId,
          evaluationFingerprint: body.evaluationFingerprint,
          alternativeRevisionId: body.alternativeRevisionId,
          serviceId: body.serviceId,
          serviceRevisionId: body.serviceRevisionId,
          period: body.period,
        })
        const caseRevision = await tx.cases.getRevision(boundary, body.caseRevisionId),
          alternative = await tx.cases.getAlternativeRevision(boundary, body.alternativeRevisionId)
        if (
          !caseRevision ||
          caseRevision.entityId !== body.caseId ||
          alternative?.caseRevisionId !== caseRevision.id ||
          alternative.changeType !== 'self_hosted' ||
          canonicalJson(body) !== canonicalJson(expected) ||
          boundary.target.type !== 'service' ||
          boundary.target.serviceId !== body.serviceId ||
          boundary.target.serviceRevisionId !== body.serviceRevisionId ||
          canonicalJson(boundary.period) !== canonicalJson(body.period) ||
          canonicalJson(line.servicePeriod) !== canonicalJson(body.period) ||
          !fixed.frame.materializable ||
          line.schemaVersion !== 1 ||
          line.categoryId !== 'facility_energy' ||
          line.legacyComponent !== 'facility' ||
          line.origin !== 'manual_assumption' ||
          line.evidenceLevel !== 'mixed' ||
          line.sourceLineKey !== `historical-electricity:${body.alternativeRevisionId}` ||
          line.originalAmount.status === 'calculated' ||
          canonicalJson(line.originalAmount) !== canonicalJson(fixed.frame.serviceCost) ||
          line.fx !== null ||
          line.rate !== null ||
          line.quantity !== null ||
          line.cashDate !== null ||
          line.inclusion !== 'separate' ||
          !line.provenance.syntheticDependency ||
          boundary.reportingCurrency !== 'KRW' ||
          boundary.recognitionBasis !== 'period_cost'
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
    },
  }
}
