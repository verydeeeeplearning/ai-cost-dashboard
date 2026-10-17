import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import type { SyntheticRevenueBinding } from './use-cases/read-decision-commercial-plan'
export interface PreparedSyntheticCommercialFeed extends SyntheticRevenueBinding {
  readonly organizationId: string
  readonly dataMode: 'demo'
  readonly mappingPurpose: 'commercial-revenue-json-identity/1'
  readonly mappingHash: string
}
import type { DecisionCommercialDependencies } from './use-cases/read-decision-commercial-plan'

/** 별도 prepare 명령이 저장한 합성 매출 identity mapping만 받습니다. 조회 중 자료를 생성하지 않습니다. */
export function createPreparedSyntheticCommercialFeedResolver(
  prepared: PreparedSyntheticCommercialFeed,
): NonNullable<DecisionCommercialDependencies['resolveSyntheticRevenueBinding']> {
  assertEnterpriseScope(prepared)
  for (const id of [
    prepared.serviceId,
    prepared.definitionRevisionId,
    prepared.sourceRevisionId,
    prepared.mappingRevisionId,
  ])
    assertEnterpriseUuid(id)
  if (
    prepared.dataMode !== 'demo' ||
    prepared.mappingPurpose !== 'commercial-revenue-json-identity/1'
  )
    throw new TypeError('명시적으로 준비한 합성 매출 JSON mapping이 필요합니다.')
  const stored = Object.freeze({ ...prepared, period: Object.freeze({ ...prepared.period }) })
  return async (_context, requested, serviceId, tx, pin) => {
    if (
      requested.organizationId !== stored.organizationId ||
      requested.dataMode !== stored.dataMode ||
      serviceId !== stored.serviceId ||
      pin.definitionRevisionId !== stored.definitionRevisionId ||
      pin.unit !== stored.unit ||
      canonicalJson(pin.period) !== canonicalJson(stored.period)
    )
      return null
    const definition = await tx.measurements.getOutcomeDefinition(
      requested,
      stored.definitionRevisionId,
    )
    if (!definition || definition.serviceId !== serviceId) return null
    const evidenceContext = { scope: 'organization' as const, ...requested }
    const proof = await tx.evidence.getEvidence(evidenceContext, stored.mappingRevisionId)
    if (
      !proof ||
      proof.payloadHash !== stored.mappingHash ||
      proof.sourceRevisionId !== stored.sourceRevisionId ||
      proof.method !== stored.mappingPurpose ||
      proof.originalUnit !== stored.unit ||
      proof.population !== serviceId ||
      proof.measurementBoundary !==
        canonicalJson({
          definitionRevisionId: stored.definitionRevisionId,
          period: stored.period,
        }) ||
      !proof.provenance.syntheticDependency
    )
      return null
    // 원천의 현재 read/store/process/internal_report 권리는 reader와 기존 저장 명령이 각각 검사합니다.
    if (canonicalJson(definition.period) !== canonicalJson(stored.period)) return null
    return {
      sourceRevisionId: stored.sourceRevisionId,
      mappingRevisionId: stored.mappingRevisionId,
      serviceId,
      definitionRevisionId: stored.definitionRevisionId,
      unit: stored.unit,
      period: stored.period,
    }
  }
}
