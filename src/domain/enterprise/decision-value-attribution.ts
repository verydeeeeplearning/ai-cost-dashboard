import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertActualBasis,
  sameActualBasis,
  type ActualCostBasis,
  type ScopedCost,
} from './actuals-comparison'
import {
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
} from './context'
import { assertValueClaim, reconcileValueClaims, type ValueClaimRevision } from './realized-value'
import type { DecisionFollowupBasis } from './decision-followup-comparison'

export interface DecisionValueEffectOrigin {
  readonly sourceEntityId: string
  readonly economicEventId: string
  readonly kind: ValueClaimRevision['kind']
}
export interface DecisionValueEffectOwner {
  readonly effectKey: string
  readonly caseId: string
  readonly valueEntityId: string
}
export interface DecisionValueAttributionDocument extends DecisionFollowupBasis {
  readonly id: string
  readonly schemaVersion: 1
  readonly policyVersion: 'decision-value-attribution/1'
  readonly caseId: string
  readonly caseRevisionId: string
  readonly decisionRecordId: string
  readonly comparisonId: string
  readonly comparisonPayloadHash: string
  readonly valueClaimRevisionId: string
  readonly valueClaimPayloadHash: string
  readonly valueEntityId: string
  readonly effectKey: string
  readonly effectOrigin: DecisionValueEffectOrigin
  readonly resolution: 'representative' | 'excluded'
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
  readonly syntheticDependency: boolean
}
export function assertDecisionValueAttribution(
  document: DecisionValueAttributionDocument,
  claim: ValueClaimRevision,
  basis: DecisionFollowupBasis,
) {
  assertValueClaim(claim)
  assertActualBasis(document)
  assertSameEnterpriseScope(basis, document)
  for (const id of [
    document.id,
    document.caseId,
    document.caseRevisionId,
    document.decisionRecordId,
    document.comparisonId,
    document.valueClaimRevisionId,
    document.valueEntityId,
    document.effectOrigin.sourceEntityId,
    document.createdBy,
  ])
    assertEnterpriseUuid(id)
  assertEnterpriseTimestamp(document.createdAt, 'createdAt')
  if (
    document.schemaVersion !== 1 ||
    document.policyVersion !== 'decision-value-attribution/1' ||
    [document.payloadHash, document.comparisonPayloadHash, document.valueClaimPayloadHash].some(
      (hash) => !/^[a-f0-9]{64}$/.test(hash),
    ) ||
    !sameActualBasis(document, claim) ||
    !sameActualBasis(document, basis) ||
    document.populationId !== basis.populationId ||
    document.cohortId !== basis.cohortId ||
    document.cohortBasis !== basis.cohortBasis ||
    document.definitionRevisionIds.join(':') !== basis.definitionRevisionIds.join(':') ||
    document.valueClaimRevisionId !== claim.id ||
    document.valueClaimPayloadHash !== claim.payloadHash ||
    document.valueEntityId !== claim.entityId ||
    document.effectKey !== claim.effectKey ||
    !document.effectOrigin.economicEventId.trim() ||
    document.effectOrigin.kind !== claim.kind ||
    document.resolution !== claim.duplicateResolution ||
    !['representative', 'excluded'].includes(document.resolution)
  )
    throw new InvalidInputError(
      'attribution',
      '귀속은 같은 고정 주장·비교 범위·원천 효과와 검토 결과를 참조해야 합니다.',
    )
  if (
    document.resolution === 'representative' &&
    !['reviewed', 'finance_confirmed'].includes(claim.state)
  )
    throw new InvalidInputError('state', '대표 귀속에는 기존 가치 검토가 필요합니다.')
  if (!document.syntheticDependency && (claim.syntheticDependency || basis.dataMode === 'demo'))
    throw new InvalidInputError(
      'syntheticDependency',
      '합성 가치의 귀속을 고객 실현 성과로 표시할 수 없습니다.',
    )
}
export function assertRepresentativeValueOwner(
  proposed: DecisionValueEffectOwner,
  owner: DecisionValueEffectOwner | null,
) {
  if (
    owner &&
    (owner.effectKey !== proposed.effectKey ||
      owner.caseId !== proposed.caseId ||
      owner.valueEntityId !== proposed.valueEntityId)
  )
    throw new InvalidInputError(
      'effectKey',
      '같은 원천 성과를 다른 안건이나 가치 주장 엔터티의 대표 편익으로 중복 귀속할 수 없습니다.',
    )
}
export function reconcileDecisionValueAttributions(
  attributions: readonly DecisionValueAttributionDocument[],
  claims: readonly ValueClaimRevision[],
  cost: ScopedCost & {
    readonly lines: readonly (ActualCostBasis & {
      readonly lineId: string
      readonly economicEventId: string
      readonly amount: string
    })[]
  },
  basis: DecisionFollowupBasis,
) {
  const owners = new Map<string, DecisionValueEffectOwner>(),
    unique = new Set<string>(),
    selected: ValueClaimRevision[] = []
  for (const attribution of attributions) {
    if (attribution.resolution === 'representative') {
      const owner = owners.get(attribution.effectKey)
      if (
        owner &&
        (owner.caseId !== attribution.caseId || owner.valueEntityId !== attribution.valueEntityId)
      )
        return { status: 'unknown' as const, reasonCode: 'DUPLICATE_VALUE_ATTRIBUTION' }
      owners.set(attribution.effectKey, attribution)
    }
  }
  for (const attribution of attributions) {
    const claim = claims.find((value) => value.id === attribution.valueClaimRevisionId)
    if (!claim) return { status: 'unknown' as const, reasonCode: 'VALUE_ATTRIBUTION_INPUT_MISSING' }
    assertDecisionValueAttribution(attribution, claim, basis)
    if (!unique.has(claim.id)) {
      unique.add(claim.id)
      selected.push(claim)
    }
  }
  return reconcileValueClaims(selected, cost)
}
