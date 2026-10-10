import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { USER_ID } from '../../../support/platform-db'

describe('고정 평가 분석 작업 실제 SQL·HTTP 연결', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('202 접수 → 계산 → 새 GET 결과와 재전송이 같고 GET은 저장하지 않습니다', async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const params = { organizationId: scope.organizationId, caseId }
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    const logs: string[] = []
    const routes = createDecisionAnalysisJobRoutes({ ...f.deps, log: (line) => logs.push(line) })
    const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/analysis-jobs`
    const body = {
      dataMode: 'demo',
      expectedCaseRevisionId: fixed!.caseRevisionId,
      evaluationRunId,
      evaluationFingerprint: fixed!.document.fingerprint,
      analysisKind: 'cost_graphs',
      parameters: { axis: 'none', values: [], searchResolution: null },
    }
    const key = randomUUID()
    const queued = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(path, 'POST', body, key),
      params,
    )
    expect(queued.status, logs.join('\n')).toBe(202)
    const job = queued.body as DecisionAnalysisJobView
    expect(job.state).toBe('queued')
    const jobParams = { ...params, jobId: job.jobId }
    const jobPath = `/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${job.jobId}`
    const result = await callRoute(
      routes.analysisJobsRun,
      f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
      jobParams,
    )
    expect(result.status).toBe(200)
    expect((result.body as DecisionAnalysisJobView).state).toBe('completed')
    expect((result.body as DecisionAnalysisJobView).result?.output.analysisKind).toBe('cost_graphs')
    const counts = async () =>
      (
        await f!.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) as revisions, (select count(*) from audit_events) as audits',
        )
      ).rows
    const before = await counts()
    const read = await callRoute(
      routes.analysisJobsRead,
      new Request(`http://localhost${jobPath}?dataMode=demo`),
      jobParams,
    )
    expect(read.status).toBe(200)
    expect(read.body).toEqual(result.body)
    const status = await callRoute(
      routes.analysisJobsStatus,
      new Request(`http://localhost${path}?dataMode=demo&evaluationRunId=${evaluationRunId}`),
      params,
    )
    expect(status.status).toBe(200)
    expect(status.body).toMatchObject({
      jobs: { cost_graphs: { jobId: job.jobId, state: 'completed' } },
      startAvailable: { sensitivity: false },
    })
    expect(await counts()).toEqual(before)
    const replay = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(path, 'POST', body, key),
      params,
    )
    expect((replay.body as DecisionAnalysisJobView).jobId).toBe(job.jobId)
    const wrongMode = await callRoute(
      routes.analysisJobsRead,
      new Request(`http://localhost${jobPath}?dataMode=customer`),
      jobParams,
    )
    expect(wrongMode.status).toBe(404)
    const injected = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(path, 'POST', { ...body, amount: '1' }),
      params,
    )
    expect(injected.status).toBe(400)
    const changed = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(path, 'POST', { ...body, evaluationFingerprint: 'f'.repeat(64) }, key),
      params,
    )
    expect(changed.status).toBe(409)
    await f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    const denied = await callRoute(
      routes.analysisJobsRead,
      new Request(`http://localhost${jobPath}?dataMode=demo`),
      jobParams,
    )
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain('12320000')
    const deniedReplay = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(path, 'POST', body, key),
      params,
    )
    expect(deniedReplay.status).toBe(403)
  })
})
