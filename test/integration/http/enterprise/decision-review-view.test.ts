import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDecisionReviewCashFixture } from '../../../support/decision-review-cash'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import type { DecisionReviewView } from '@/application/enterprise/dtos/decision-review'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'

describe('고정 계약 현금 검토 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createDecisionReviewCashFixture>>
  beforeAll(async () => {
    f = await createDecisionReviewCashFixture()
  })
  afterAll(async () => {
    await f?.close()
  })
  it('같은 고정 평가의 선납 지급·기간 원가·의무를 분리하고 GET에서 쓰지 않습니다', async () => {
    const scope = f.bootstrap.scope,
      caseId = f.reviewCase.decisionCase.id,
      fixed = f.reviewEvaluation
    const route = createDecisionReviewViewRoute(f.deps),
      path = `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}/review`,
      params = { organizationId: scope.organizationId, caseId }
    const counts = async () =>
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_decision_records) decisions, (select count(*) from enterprise_workflow_revisions) revisions, (select count(*) from audit_events) audits',
        )
      ).rows[0]
    const before = await counts(),
      url = `${path}?dataMode=demo&evaluationRunId=${fixed.id}&fingerprint=${fixed.document.fingerprint}`
    const response = await callRoute(route, f.f.request(url), params)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const value = response.body as DecisionReviewView,
      change = value.g06.alternatives[1]!
    expect(value.evaluation.id).toBe(fixed.id)
    expect(value.workspace).toBeNull()
    expect(value.g06.alternatives[0]!.timeline?.cash.keepOutflow).toMatchObject({
      amount: '3000000',
    })
    expect(change.timeline?.cash.switchOutflow).toMatchObject({
      amount: '6100000',
      currency: 'KRW',
    })
    expect(change.timeline?.periodCost).toMatchObject({
      status: 'calculated',
      value: { amount: '3050000' },
    })
    expect(change.timeline?.changeObligations.hypothetical.amount).toBe('6100000')
    expect(await counts()).toEqual(before)
    expect((await callRoute(route, f.f.request(url), params)).body).toEqual(value)
    expect(
      (
        await callRoute(
          route,
          f.f.request(url + '&fingerprint=' + fixed.document.fingerprint),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          route,
          f.f.request(url.replace(fixed.document.fingerprint, '0'.repeat(64))),
          params,
        )
      ).status,
    ).toBe(409)
    expect((await callRoute(route, f.f.request(path + '?dataMode=demo'), params)).status).toBe(400)
    const workflowFixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, f.bootstrap.evaluationRunId),
    )
    const workflowPath = `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${f.bootstrap.caseId}/review?dataMode=demo&evaluationRunId=${workflowFixed!.id}&fingerprint=${workflowFixed!.document.fingerprint}`
    const workflowResponse = await callRoute(route, f.f.request(workflowPath), {
      organizationId: scope.organizationId,
      caseId: f.bootstrap.caseId,
    })
    expect(workflowResponse.status, JSON.stringify(workflowResponse.body)).toBe(200)
    const workflow = workflowResponse.body as DecisionReviewView
    expect(workflow.workspace?.basis.fingerprint).toBe(workflowFixed!.document.fingerprint)
    expect(workflow.g06.sourceLedgers.length).toBeGreaterThan(0)
    expect(
      workflow.g06.alternatives.every(
        (alternative) =>
          alternative.timeline === null &&
          alternative.reasonCode === 'FIXED_CONTRACT_SCHEDULE_UNAVAILABLE',
      ),
    ).toBe(true)
    expect(await counts()).toEqual(before)
    await f.f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    expect((await callRoute(route, f.f.request(url), params)).status).toBe(404)
    expect(await counts()).toEqual(before)
  })
})
