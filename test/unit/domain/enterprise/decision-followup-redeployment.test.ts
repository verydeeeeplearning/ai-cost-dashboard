import { describe, expect, it } from 'vitest'
import { projectDecisionFollowupRedeployment } from '@/domain/enterprise/decision-followup-redeployment'
import type {
  OperatingModelRecord,
  RedeploymentPlanRecord,
} from '@/domain/enterprise/operating-revisions'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'
function fixture() {
  const f = decisionFollowupFixture(),
    raw = operatingRecordFixture()
  const operating: OperatingModelRecord = {
    ...raw,
    ...f.scope,
    id: followupId(710),
    entityId: followupId(711),
    serviceId: f.basis.serviceId,
    serviceRevisionId: followupId(712),
    laborDatasetRevisionId: f.actualLabor.dataset.id,
    model: {
      ...raw.model,
      scope: f.scope,
      period: f.basis.period,
      populationId: f.basis.populationId,
      steps: [
        {
          ...raw.model.steps[0]!,
          roleId: 'reviewer',
          humanMinutesPerItem: '0.9',
          retryPolicyId: null,
        },
      ],
      retryPolicies: [],
      capacities: [
        {
          id: 'capacity',
          capacitySourceId: 'released-review',
          roleId: 'reviewer',
          availableMinutes: '120',
        },
      ],
      assignments: [{ stepId: 'review', capacityId: 'capacity', minutes: '90' }],
    },
    assisted: {
      ...raw.assisted,
      scope: f.scope,
      demand: {
        value: '100',
        unit: 'item',
        period: f.basis.period,
        populationId: f.basis.populationId,
      },
      baselineMinutesPerItem: '1.2',
      reviewMinutesPerItem: '0.9',
      acceptedAdjustmentMinutesPerItem: '0',
      fallbackMinutesPerItem: '1.2',
      acceptedFraction: '1',
      retryPolicy: { id: 'none', maxAdditionalAttempts: 0, retryFraction: '0' },
      operationsMinutes: '0',
    },
  }
  const plan: RedeploymentPlanRecord = {
    ...f.scope,
    id: followupId(720),
    entityId: followupId(721),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: operating.createdAt,
    createdBy: operating.createdBy,
    serviceId: operating.serviceId,
    serviceRevisionId: operating.serviceRevisionId,
    name: '고정 재배치 계획',
    evidenceRefs: [],
    kind: 'redeployment_plan',
    operatingRevisionId: operating.id,
    plan: {
      scope: f.scope,
      period: f.basis.period,
      sources: [
        {
          capacitySourceId: 'released-review',
          roleId: 'reviewer',
          availableMinutes: '30',
          evidenceState: 'observed',
        },
      ],
      events: [
        {
          id: 'planned',
          capacitySourceId: 'released-review',
          targetServiceId: f.basis.serviceId,
          roleId: 'reviewer',
          minutes: '20',
          stage: 'planned',
          previousEventId: null,
          evidenceRevisionId: null,
        },
      ],
    },
    eventBindings: [
      {
        eventId: 'planned',
        targetServiceRevisionId: operating.serviceRevisionId,
        evidenceRef: null,
        execution: null,
        laborDatasetRevisionId: null,
        claimBasis: 'planned',
      },
    ],
  }
  return {
    basis: f.basis,
    source: { plan, operating },
    actualLabor: f.actualLabor.dataset,
    releasedLabor: { saved: '30', unit: 'person_minute' as const },
  }
}
describe('명시 pin에 연결한 재배치 단계 projection', () => {
  it('같은 고정 공수·운영 개정의 단계별 분량을 기존 검증으로 보존합니다', () => {
    const f = fixture(),
      before = JSON.stringify(f),
      result = projectDecisionFollowupRedeployment(f)
    expect(result).toMatchObject({
      status: 'calculated',
      planRevisionId: f.source.plan.id,
      operatingRevisionId: f.source.operating.id,
      availableMinutes: '30',
      stageMinutes: { planned: '20', assignment_confirmed: '0', executed: '0', observed: '0' },
      syntheticDependency: true,
    })
    expect(JSON.stringify(f)).toBe(before)
  })
  it('pin 누락과 다른 공수 개정·초과 용량을 미확인으로 반환합니다', () => {
    const f = fixture()
    expect(projectDecisionFollowupRedeployment({ ...f, source: null })).toMatchObject({
      status: 'unknown',
      reasonCode: 'REDEPLOYMENT_PLAN_UNPINNED',
    })
    expect(
      projectDecisionFollowupRedeployment({
        ...f,
        source: {
          ...f.source,
          operating: { ...f.source.operating, laborDatasetRevisionId: followupId(999) },
        },
      }),
    ).toMatchObject({ status: 'unknown', reasonCode: 'REDEPLOYMENT_LABOR_PIN_MISMATCH' })
    expect(
      projectDecisionFollowupRedeployment({
        ...f,
        releasedLabor: { saved: '10', unit: 'person_minute' },
      }),
    ).toMatchObject({ status: 'unknown', reasonCode: 'REDEPLOYMENT_EXCEEDS_RELEASED_TIME' })
  })
})
