import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'

describe('공개 단가와 저장 운영 모델의 수요 분석 HTTP', () => {
  let f: Awaited<ReturnType<typeof createDecisionPlanningBrowserFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })
  it('금액 입력 없이 모델 고정·분석·복원을 수행하고 처리 권리와 조회 권리를 구분합니다', async () => {
    f = await createDecisionPlanningBrowserFixture()
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const params = { organizationId: scope.organizationId, caseId }
    const logs: string[] = []
    const routes = createDecisionAnalysisJobRoutes({ ...f.deps, log: (line) => logs.push(line) })
    const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}`
    const selection = f.model.selection
    const { scope: _scope, caseId: _caseId, ...selected } = selection
    void _scope
    void _caseId
    const body = { ...selected, dataMode: 'demo' }
    const key = randomUUID()
    const fixed = await callRoute(
      routes.analysisModelFix,
      f.f.request(`${path}/analysis-models`, 'POST', body, key),
      params,
    )
    expect(fixed.status, logs.join('\n')).toBe(201)
    expect(fixed.body).toMatchObject({
      id: f.model.id,
      sourceManifestHash: f.model.sourceManifestHash,
    })
    const repeat = await callRoute(
      routes.analysisModelFix,
      f.f.request(`${path}/analysis-models`, 'POST', body, key),
      params,
    )
    expect(repeat.body).toEqual(fixed.body)
    const injected = await callRoute(
      routes.analysisModelFix,
      f.f.request(`${path}/analysis-models`, 'POST', { ...body, amount: '1' }),
      params,
    )
    expect(injected.status).toBe(400)
    const readStatus = () =>
      callRoute(
        routes.analysisJobsStatus,
        new Request(
          `http://localhost${path}/analysis-jobs?dataMode=demo&evaluationRunId=${evaluationRunId}`,
        ),
        params,
      )
    const before = await readStatus()
    expect(before.status, logs.join('\n')).toBe(200)
    const status = before.body as DecisionAnalysisStatus
    expect(status.startAvailable.sensitivity).toBe(true)
    expect(status.sensitivityModel?.publicSources.map((source) => source.publisher)).toEqual(
      expect.arrayContaining(['Google', 'European Central Bank']),
    )
    const queued = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(`${path}/analysis-jobs`, 'POST', {
        dataMode: 'demo',
        expectedCaseRevisionId: selection.caseRevisionId,
        evaluationRunId,
        evaluationFingerprint: f.model.evaluationFingerprint,
        analysisKind: 'sensitivity',
        parameters: status.sensitivityModel!.parameters,
      }),
      params,
    )
    expect(queued.status, logs.join('\n')).toBe(202)
    const job = queued.body as DecisionAnalysisJobView
    const jobParams = { ...params, jobId: job.jobId }
    const jobPath = `/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${job.jobId}`
    const completed = await callRoute(
      routes.analysisJobsRun,
      f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
      jobParams,
    )
    expect(completed.status, logs.join('\n')).toBe(200)
    expect(completed.body).toMatchObject({
      state: 'completed',
      result: { output: { analysisKind: 'sensitivity' } },
    })
    const counts = async () =>
      (
        await f!.f.database.client.query(
          'select (select count(*) from enterprise_analysis_models) as models, (select count(*) from enterprise_analysis_job_results) as results, (select count(*) from enterprise_workflow_revisions) as revisions, (select count(*) from audit_events) as audits',
        )
      ).rows
    const saved = await counts()
    const restored = await readStatus()
    expect((restored.body as DecisionAnalysisStatus).jobs.sensitivity).toEqual(completed.body)
    expect(await counts()).toEqual(saved)
    const rightsDeps = {
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      clock: f.clock,
    }
    const rights = new ReviewEnterpriseSourceRights(rightsDeps)
    const source = f.planning.publicSources[0]!
    const plan = preparePublishedPublicEconomicSources()[0]!
    const deniedProcess = await rights.execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: source.rights.id, generation: 1 },
    )
    const readable = await readStatus()
    expect(readable.status, logs.join('\n')).toBe(200)
    expect(readable.body).toMatchObject({
      startAvailable: { sensitivity: false },
      jobs: { sensitivity: { state: 'completed' } },
    })
    const deniedNew = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(`${path}/analysis-jobs`, 'POST', {
        dataMode: 'demo',
        expectedCaseRevisionId: selection.caseRevisionId,
        evaluationRunId,
        evaluationFingerprint: f.model.evaluationFingerprint,
        analysisKind: 'sensitivity',
        parameters: status.sensitivityModel!.parameters,
      }),
      params,
    )
    expect(deniedNew.status).toBe(403)
    await rights.execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, read: 'denied' } },
      { revisionId: deniedProcess.id, generation: 2 },
    )
    const deniedRead = await readStatus()
    expect(deniedRead.status).toBe(403)
    expect(deniedRead.body).not.toHaveProperty('jobs')
  })
})
