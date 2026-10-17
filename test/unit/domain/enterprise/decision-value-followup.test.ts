import { describe, expect, it } from 'vitest'
import {
  assertDecisionValueAttribution,
  assertRepresentativeValueOwner,
  reconcileDecisionValueAttributions,
} from '@/domain/enterprise/decision-value-attribution'
import type { ValueClaimRevision } from '@/domain/enterprise/realized-value'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
function fixture() {
  const f = decisionFollowupFixture(),
    claim: ValueClaimRevision = {
      ...f.basis,
      id: followupId(501),
      entityId: followupId(502),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'e'.repeat(64),
      createdAt: '2026-11-02T00:00:00Z',
      createdBy: f.execution.observation.createdBy,
      kind: 'potential_labor',
      amount: '300',
      effectKey: 'same-fixed-labor-effect',
      duplicateResolution: 'representative',
      state: 'reviewed',
      evidenceRevisionIds: [followupId(503)],
      adjustments: [],
      syntheticDependency: true,
    }
  const attribution = {
    ...f.basis,
    id: followupId(510),
    schemaVersion: 1 as const,
    policyVersion: 'decision-value-attribution/1' as const,
    caseId: followupId(511),
    caseRevisionId: f.originalPlan.caseRevisionId,
    decisionRecordId: f.execution.observation.decisionRecordId,
    comparisonId: followupId(512),
    comparisonPayloadHash: 'f'.repeat(64),
    valueClaimRevisionId: claim.id,
    valueClaimPayloadHash: claim.payloadHash,
    valueEntityId: claim.entityId,
    effectKey: claim.effectKey,
    effectOrigin: {
      sourceEntityId: followupId(520),
      economicEventId: 'labor-event-13',
      kind: claim.kind,
    },
    resolution: 'representative' as const,
    createdAt: claim.createdAt,
    createdBy: claim.createdBy,
    payloadHash: 'a'.repeat(64),
    syntheticDependency: true,
  }
  return { f, claim, attribution }
}
describe('실행 비교의 가치 귀속', () => {
  it('합성 잠재 인력 가치를 재무 확정으로 승격하지 않습니다', () => {
    const f = fixture()
    expect(() =>
      assertDecisionValueAttribution(
        f.attribution,
        { ...f.claim, state: 'finance_confirmed' },
        f.f.basis,
      ),
    ).toThrow()
    assertDecisionValueAttribution(f.attribution, f.claim, f.f.basis)
    const result = reconcileDecisionValueAttributions(
      [f.attribution],
      [f.claim],
      { ...f.f.basis, amount: '810', complete: true, lines: [] },
      f.f.basis,
    )
    expect(result).toMatchObject({
      status: 'calculated',
      grossBenefit: '300',
      netBenefit: '-510',
      basis: 'assumed',
    })
  })
  it('같은 원천 성과를 다른 안건 또는 다른 가치 엔터티의 대표 편익으로 중복 귀속하지 않습니다', () => {
    const f = fixture()
    expect(() =>
      assertRepresentativeValueOwner(f.attribution, {
        effectKey: f.claim.effectKey,
        caseId: followupId(999),
        valueEntityId: f.claim.entityId,
      }),
    ).toThrow()
    expect(() =>
      assertRepresentativeValueOwner(f.attribution, {
        effectKey: f.claim.effectKey,
        caseId: f.attribution.caseId,
        valueEntityId: followupId(998),
      }),
    ).toThrow()
    assertRepresentativeValueOwner(f.attribution, {
      effectKey: f.claim.effectKey,
      caseId: f.attribution.caseId,
      valueEntityId: f.claim.entityId,
    })
  })
  it('같은 비교의 명시 원가·cohort만 대사하고 불완전 원가나 중복 주장 집합은 미확인으로 둡니다', () => {
    const f = fixture()
    expect(
      reconcileDecisionValueAttributions(
        [f.attribution],
        [f.claim],
        { ...f.f.basis, amount: '810', complete: false, lines: [] },
        f.f.basis,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'COST_INCOMPLETE' })
    expect(() =>
      assertDecisionValueAttribution(
        { ...f.attribution, cohortId: 'foreign-cohort' },
        f.claim,
        f.f.basis,
      ),
    ).toThrow()
    expect(
      reconcileDecisionValueAttributions(
        [
          f.attribution,
          {
            ...f.attribution,
            id: followupId(900),
            caseId: followupId(901),
            valueEntityId: followupId(902),
          },
        ],
        [f.claim],
        { ...f.f.basis, amount: '810', complete: true, lines: [] },
        f.f.basis,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'DUPLICATE_VALUE_ATTRIBUTION' })
  })
})
