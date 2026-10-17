import assert from 'node:assert/strict'
import {
  EnterpriseOperations,
  recordOperatingAudit,
} from '@/application/enterprise/use-cases/enterprise-operations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { operatingRecordFixture } from './enterprise-operations-fixtures'
import type { createDecisionFollowupExecutionFixture } from './decision-followup-execution-fixture'
import type { seedDecisionFollowupMeasurementFixture } from './decision-followup-measurement-fixture'
/** 기존 운영/재배치 정상 명령을 사용하며 실제 실행·재무 확인으로 승격하지 않습니다. */
export async function seedDecisionFollowupRedeploymentFixture(
  f: Awaited<ReturnType<typeof createDecisionFollowupExecutionFixture>>,
  measurements: Awaited<ReturnType<typeof seedDecisionFollowupMeasurementFixture>>,
) {
  const c = f.getContext(),
    raw = operatingRecordFixture(),
    service = f.caseRevision.targets.find((target) => target.type === 'service')
  assert.ok(service && service.type === 'service')
  const unitOfWork = new DrizzleEnterpriseOperatingUnitOfWork(f.f.database.db, () =>
    c.now.toISOString(),
  )
  const operations = new EnterpriseOperations({
    unitOfWork,
    hasher: f.deps.hasher,
    ids: f.deps.ids,
    capabilities: enterpriseCapabilities({ operations: true }),
    audit: recordOperatingAudit,
  })
  const operating = await operations.save(c, {
    scope: f.scope,
    fields: {
      kind: 'operating_model',
      name: '합성 실제 공수 pin에 대응한 운영 계획',
      serviceId: f.serviceId,
      serviceRevisionId: service.serviceRevisionId,
      evidenceRefs: [],
      laborDatasetRevisionId: measurements.actualLabor.id,
      pricing: null,
      model: {
        ...raw.model,
        period: f.period,
        populationId: measurements.populationId,
        steps: [
          {
            ...raw.model.steps[0]!,
            roleId: 'support-operator',
            humanMinutesPerItem: '90',
            retryPolicyId: null,
          },
        ],
        retryPolicies: [],
        capacities: [
          {
            id: 'support-operator-capacity',
            capacitySourceId: 'dwi33-released-support',
            roleId: 'support-operator',
            availableMinutes: '12000',
          },
        ],
        assignments: [
          { stepId: 'review', capacityId: 'support-operator-capacity', minutes: '9000' },
        ],
      },
      assisted: {
        ...raw.assisted,
        demand: {
          value: '100',
          unit: 'item',
          period: f.period,
          populationId: measurements.populationId,
        },
        baselineMinutesPerItem: '120',
        reviewMinutesPerItem: '90',
        acceptedAdjustmentMinutesPerItem: '0',
        fallbackMinutesPerItem: '120',
        acceptedFraction: '1',
        retryPolicy: { id: 'none', maxAdditionalAttempts: 0, retryFraction: '0' },
        operationsMinutes: '0',
      },
    },
  })
  let plan = await operations.save(c, {
    scope: f.scope,
    fields: {
      kind: 'redeployment_plan',
      name: '합성 확보 공수의 고정 재배치 계획',
      operatingRevisionId: operating.revision.id,
      evidenceRefs: [],
      sources: [{ capacityId: 'support-operator-capacity', minutes: '3000' }],
    },
  })
  plan = await operations.appendEvent(c, {
    scope: f.scope,
    recordId: plan.identity.id,
    expectedRevisionId: plan.revision.id,
    expectedGeneration: plan.identity.generation,
    event: {
      capacitySourceId: 'dwi33-released-support',
      targetServiceId: f.serviceId,
      targetServiceRevisionId: service.serviceRevisionId,
      roleId: 'support-operator',
      minutes: '2000',
      stage: 'planned',
      previousEventId: null,
      evidenceRef: null,
      execution: null,
      laborDatasetRevisionId: null,
      claimBasis: 'planned',
    },
  })
  if (plan.revision.kind !== 'redeployment_plan') throw new Error('고정 재배치 계획이 필요합니다.')
  const previousEventId = plan.revision.plan.events.at(-1)!.id
  plan = await operations.appendEvent(c, {
    scope: f.scope,
    recordId: plan.identity.id,
    expectedRevisionId: plan.revision.id,
    expectedGeneration: plan.identity.generation,
    event: {
      capacitySourceId: 'dwi33-released-support',
      targetServiceId: f.serviceId,
      targetServiceRevisionId: service.serviceRevisionId,
      roleId: 'support-operator',
      minutes: '1800',
      stage: 'assignment_confirmed',
      previousEventId,
      evidenceRef: {
        ...f.scope,
        scope: 'organization' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: f.planning.privateEvidence.evidence.id,
        applicabilityRevisionId: f.planning.applicability.id,
      },
      execution: null,
      laborDatasetRevisionId: null,
      claimBasis: 'synthetic',
    },
  })
  return { operating, plan }
}
