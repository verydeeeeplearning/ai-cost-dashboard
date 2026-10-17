import { randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { beforeAll, expect, it } from 'vitest'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import {
  createDecisionAnalysisJobRoutes,
  createDecisionAnalysisServices,
} from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import {
  createDecisionSensitivityAxesRoutes,
  createDecisionSensitivityAxesService,
} from '@/infrastructure/http/routes/enterprise-decision-sensitivity-axes-api'
import { HydrateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-multi-axis-sensitivity'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type {
  FixedDecisionAxisPolicy,
  DecisionSensitivityAxesView,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'

let f: Awaited<ReturnType<typeof createDecisionPlanningBrowserFixture>>
beforeAll(async () => {
  f = await createDecisionPlanningBrowserFixture()
})
it('정상 E02 고정 범위 준비부터 새 축 job·receipt·GET까지 저장하고 과거 평가·모델을 보존합니다', async () => {
  try {
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const obs = new DrizzleEnterpriseObservationUnitOfWork(f.f.database.db)
    const logs: string[] = []
    const common = { ...f.deps, log: (line: string) => logs.push(line) }
    const evidence = {
      uow: { run: obs.run.bind(obs) },
      clock: f.clock,
      ids: common.ids,
      hasher: common.hasher,
    }
    const axesDeps = {
      ...common,
      unitOfWork: obs,
      idempotency: { ...common.idempotency, unitOfWork: obs },
      evidence,
      decisions: f.decisions,
      sensitivity: createDecisionAnalysisServices(common).sensitivity,
      referenceData: new DbReferenceDataRepository(f.f.database.db),
    }
    const axes = createDecisionSensitivityAxesRoutes(axesDeps)
    const jobs = createDecisionAnalysisJobRoutes(common, {
      multiAxis: new HydrateDecisionMultiAxisSensitivity({
        ...common,
        axes: createDecisionSensitivityAxesService(axesDeps),
      }),
    })
    const params = { organizationId: scope.organizationId, caseId }
    const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}`
    const query = `?dataMode=demo&evaluationRunId=${evaluationRunId}&evaluationFingerprint=${f.model.evaluationFingerprint}`
    const counts = async () =>
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) as jobs,(select count(*) from enterprise_evidence_revisions) as evidence,(select count(*) from audit_events) as audits',
        )
      ).rows
    const originalModel = canonicalJson(f.model)
    const before = await counts()
    const options = await callRoute(
      axes.sensitivityAxesRead,
      new Request(`http://localhost${path}/sensitivity-axes${query}`),
      params,
    )
    expect(options.status, logs.join('\n')).toBe(200)
    expect((options.body as DecisionSensitivityAxesView).fixedPolicy).toBeNull()
    expect(await counts()).toEqual(before)
    const pin = {
      ...scope,
      caseId,
      caseRevisionId: f.model.selection.caseRevisionId,
      evaluationRunId,
      evaluationFingerprint: f.model.evaluationFingerprint,
      modelSourceManifestHash: f.model.sourceManifestHash,
    }
    const { organizationId: _org, caseId: _case, ...body } = pin
    void _org
    void _case
    const key = randomUUID()
    const prepared = await callRoute(
      axes.sensitivityAxesPrepare,
      f.f.request(`${path}/sensitivity-axes`, 'POST', body, key),
      params,
    )
    expect(prepared.status, logs.join('\n')).toBe(200)
    const policy = prepared.body as FixedDecisionAxisPolicy
    expect(policy.document.verificationChecks).toEqual(f.model.policy.checks)
    const preparedCounts = await counts()
    const replay = await callRoute(
      axes.sensitivityAxesPrepare,
      f.f.request(`${path}/sensitivity-axes`, 'POST', body, key),
      params,
    )
    expect(replay.body).toEqual(prepared.body)
    expect(await counts()).toEqual(preparedCounts)
    const injection = await callRoute(
      axes.sensitivityAxesPrepare,
      f.f.request(`${path}/sensitivity-axes`, 'POST', { ...body, capacity: '999999' }),
      params,
    )
    expect(injection.status).toBe(400)
    const axisPolicyPin = {
      evidenceRevisionId: policy.evidenceRevisionId,
      payloadHash: policy.payloadHash,
      modelSourceManifestHash: f.model.sourceManifestHash,
    }
    for (const axis of [
      'wage_multiplier',
      'fx_rate',
      'gpu_utilization',
      'assumption_scenarios',
    ] as const) {
      const descriptor = policy.document.axes.find((a) => a.axis === axis)!
      if (axis === 'gpu_utilization' && !descriptor.allowed) {
        expect(descriptor.reasonCode).toBe('GPU_CAPACITY_UNCONFIRMED')
        const prior = await counts()
        const blocked = await callRoute(
          jobs.analysisJobsEnqueue,
          f.f.request(`${path}/analysis-jobs`, 'POST', {
            dataMode: 'demo',
            expectedCaseRevisionId: pin.caseRevisionId,
            evaluationRunId,
            evaluationFingerprint: pin.evaluationFingerprint,
            analysisKind: 'sensitivity',
            parameters: { axis, values: ['0.2', '0.65', '0.9'], searchResolution: '0.001' },
            axisPolicyPin,
          }),
          params,
        )
        expect(blocked.status).toBe(409)
        expect(await counts()).toEqual(prior)
        continue
      }
      expect(descriptor.allowed, axis).toBe(true)
      const parameters =
        axis === 'assumption_scenarios'
          ? {
              axis,
              values: [],
              searchResolution: null,
              scenarioIds: policy.document.scenarios.map((s) => s.id),
            }
          : {
              axis,
              values: [descriptor.low!, descriptor.base!, descriptor.high!],
              searchResolution: axis === 'fx_rate' ? '1' : '0.001',
            }
      const command = randomUUID()
      const enqueueBody = {
        dataMode: 'demo',
        expectedCaseRevisionId: pin.caseRevisionId,
        evaluationRunId,
        evaluationFingerprint: pin.evaluationFingerprint,
        analysisKind: 'sensitivity',
        parameters,
        axisPolicyPin,
      }
      const queued = await callRoute(
        jobs.analysisJobsEnqueue,
        f.f.request(`${path}/analysis-jobs`, 'POST', enqueueBody, command),
        params,
      )
      expect(queued.status, logs.join('\n')).toBe(202)
      const job = queued.body as DecisionAnalysisJobView,
        jobParams = { ...params, jobId: job.jobId },
        jobPath = `/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${job.jobId}`
      const completed = await callRoute(
        jobs.analysisJobsRun,
        f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
        jobParams,
      )
      expect(completed.status, logs.join('\n')).toBe(200)
      const result = (completed.body as DecisionAnalysisJobView).result!
      expect((completed.body as DecisionAnalysisJobView).state).toBe('completed')
      expect(result.output.analysisKind).toBe('sensitivity')
      if (
        result.output.analysisKind !== 'sensitivity' ||
        result.output.document.format !== 'ai-cost-dashboard/decision-multi-axis-sensitivity'
      )
        throw new Error('새 축의 실제 receipt가 필요합니다.')
      const doc = result.output.document
      expect(doc.inputManifest.fixedPolicy).toEqual(policy)
      expect(canonicalJson(doc.inputManifest.sourceManifest.model)).toBe(
        canonicalJson(f.model.model),
      )
      expect(canonicalJson(doc.inputManifest.policy)).toBe(canonicalJson(f.model.policy))
      expect(doc.result.selectionRecommended).toBe(false)
      if (axis === 'assumption_scenarios') {
        expect(doc.result.scenarios).toHaveLength(3)
        expect(doc.result.feasibleSegments).toEqual([])
        expect(doc.result.pairs.every((p) => p.events.length === 0)).toBe(true)
      }
      const saved = await counts()
      const read = await callRoute(
        jobs.analysisJobsRead,
        new Request(`http://localhost${jobPath}?dataMode=demo`),
        jobParams,
      )
      expect(read.body).toEqual(completed.body)
      const retry = await callRoute(
        jobs.analysisJobsEnqueue,
        f.f.request(`${path}/analysis-jobs`, 'POST', enqueueBody, command),
        params,
      )
      expect((retry.body as DecisionAnalysisJobView).jobId).toBe(job.jobId)
      expect(await counts()).toEqual(saved)
      const conflict = await callRoute(
        jobs.analysisJobsEnqueue,
        f.f.request(
          `${path}/analysis-jobs`,
          'POST',
          { ...enqueueBody, axisPolicyPin: { ...axisPolicyPin, payloadHash: 'f'.repeat(64) } },
          command,
        ),
        params,
      )
      expect(conflict.status).toBe(409)
      expect(await counts()).toEqual(saved)
    }
    const restored = await f.unitOfWork.readSnapshot((tx) =>
      tx.analysisModels!.getByEvaluation(scope, evaluationRunId),
    )
    expect(canonicalJson(restored)).toBe(originalModel)
    const controls = await obs.readSnapshot((tx) =>
      tx.evidence.getSourceControl({ scope: 'organization', ...scope }, policy.sourceRevisionId),
    )
    await new ReviewEnterpriseSourceRights(evidence).execute(
      f.context.actor,
      { scope: 'organization', ...scope },
      policy.sourceRevisionId,
      {
        evidenceLocation: 'document:axis-read-revoked',
        permissions: {
          read: 'denied',
          store: 'allowed',
          process: 'denied',
          internal_report: 'denied',
          external_report: 'denied',
          redistribute: 'denied',
        },
        validFrom: null,
        validUntil: null,
        attribution: '현재 읽기와 처리 중단 시험',
        restrictions: ['TEST_REVOKED'],
      },
      { revisionId: controls!.currentRightsRevisionId, generation: controls!.rightsGeneration },
    )
    const afterRevoked = await counts()
    const denied = await callRoute(
      axes.sensitivityAxesRead,
      new Request(`http://localhost${path}/sensitivity-axes${query}`),
      params,
    )
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain(policy.evidenceRevisionId)
    expect(await counts()).toEqual(afterRevoked)
  } finally {
    await f.close()
  }
}, 120_000)
