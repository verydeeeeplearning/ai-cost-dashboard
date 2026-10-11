import { afterEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createWorkSignalFixture } from '../../../support/decision-work-signal-store'
import { callRoute } from '../../../support/http'
import { createDecisionHomeRoute } from '@/infrastructure/http/routes/enterprise-decision-home-api'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import { USER_ID } from '../../../support/platform-db'

describe('검토 홈 실제 SQL·HTTP 연결', () => {
  let f: Awaited<ReturnType<typeof createWorkSignalFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('고정 신호에서 안건·저장 그래프를 조회하고 권한 회수 뒤 파생 값을 숨깁니다', async () => {
    f = await createWorkSignalFixture()
    const { scope, caseId, evaluationRunId } = f.bootstrap
    await f.observations.revise(f.getContext(), {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_signal',
        serviceId: f.serviceId,
        conditionRevisionId: f.condition.revision.id,
        targetRevisionId: f.targetRevisionId,
        causeKey: 'home-deadline',
        state: 'open',
        newEvaluationRunId: evaluationRunId,
        syntheticDependency: true,
      },
    })
    const deps = {
      ...f.deps,
      capabilities: enterpriseCapabilities({
        decisions: true,
        decision_evaluations: true,
        tca: true,
        measurements: true,
      }),
    }
    const analysis = createDecisionAnalysisJobRoutes(deps)
    const fixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    const base = `/api/organizations/${scope.organizationId}/enterprise`
    const queued = await callRoute(
      analysis.analysisJobsEnqueue,
      f.f.request(
        `${base}/decision-cases/${caseId}/analysis-jobs`,
        'POST',
        {
          dataMode: 'demo',
          expectedCaseRevisionId: fixed!.caseRevisionId,
          evaluationRunId,
          evaluationFingerprint: fixed!.document.fingerprint,
          analysisKind: 'cost_graphs',
          parameters: { axis: 'none', values: [], searchResolution: null },
        },
        randomUUID(),
      ),
      { organizationId: scope.organizationId, caseId },
    )
    expect(queued.status).toBe(202)
    const job = queued.body as DecisionAnalysisJobView
    const completed = await callRoute(
      analysis.analysisJobsRun,
      f.f.request(`${base}/analysis-jobs/${job.jobId}/run`, 'POST', { dataMode: 'demo' }),
      { organizationId: scope.organizationId, jobId: job.jobId },
    )
    expect((completed.body as DecisionAnalysisJobView).state).toBe('completed')
    const route = createDecisionHomeRoute(deps),
      params = { organizationId: scope.organizationId }
    const counts = async () =>
      (
        await f!.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) as revisions, (select count(*) from audit_events) as audits',
        )
      ).rows
    const before = await counts()
    const result = await callRoute(
      route,
      f.f.request(`${base}/views/decision-home?dataMode=demo&filter=all&limit=20`),
      params,
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('private, no-store')
    const home = result.body as DecisionHomeDto
    expect(home.workItems.items).toHaveLength(1)
    expect(home.workItems.summary.all).toBe(1)
    expect(home.caseLinks[home.workItems.items[0]!.workItemId]).toMatchObject({
      caseId,
      evaluationRunId,
    })
    expect(home.trend).toMatchObject({
      status: 'available',
      scope: 'linked_work_item',
      jobId: job.jobId,
    })
    expect(await counts()).toEqual(before)
    for (const query of [
      'dataMode=demo&dataMode=customer',
      'dataMode=demo&amount=1',
      'dataMode=demo&limit=0',
      'dataMode=demo&limit=51',
      'dataMode=demo&filter=unknown',
    ])
      expect(
        (await callRoute(route, f.f.request(`${base}/views/decision-home?${query}`), params))
          .status,
      ).toBe(400)
    const customer = await callRoute(
      route,
      f.f.request(`${base}/views/decision-home?dataMode=customer`),
      params,
    )
    expect(customer.status).toBe(200)
    expect((customer.body as DecisionHomeDto).workItems.items).toEqual([])
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    const restricted = await callRoute(
      route,
      f.f.request(`${base}/views/decision-home?dataMode=demo`),
      params,
    )
    expect(restricted.status).toBe(200)
    expect((restricted.body as DecisionHomeDto).trend.status).toBe('unavailable')
    expect((restricted.body as DecisionHomeDto).caseLinks).toEqual({})
    expect(JSON.stringify(restricted.body)).not.toContain(job.jobId)
    expect(await counts()).toEqual(before)
  }, 60000)
})
