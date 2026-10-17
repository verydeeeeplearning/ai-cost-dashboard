import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDecisionAnalysisJobRoutes,
  createDecisionAnalysisServices,
} from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createSupplyChainAnalysisRoutes } from '@/infrastructure/http/routes/enterprise-supply-chain-analysis-api'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { parseDecisionAnalysisJobResult } from '@/infrastructure/persistence/decision-analysis-job-schema'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'

describe('공급 초안과 동일 완료 receipt의 실제 SQL·HTTP 저장', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>> | undefined
  afterEach(async () => {
    vi.restoreAllMocks()
    await f?.close()
  })
  it('한 메모리 DB에서 null 평가 초안 → 결과2 → 고정 → 재열람하고 구형 원본·CAS·취소·lease·현재 권리를 보존합니다', async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    const fixture = f
    const { scope, caseId, evaluationRunId } = fixture.bootstrap
    let now = fixture.context.now
    const logs: string[] = []
    const deps = {
      ...fixture.deps,
      requestNow: () => now,
      supplyChainHydrator: new RegisteredSupplyChainComparisonHydrator({
        hasher: fixture.deps.hasher,
      }),
      log: (line: string) => logs.push(line),
    }
    const services = createDecisionAnalysisServices(deps)
    const routes = createSupplyChainAnalysisRoutes(deps)
    const jobs = createDecisionAnalysisJobRoutes(deps)
    const params = { organizationId: scope.organizationId, caseId }
    const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}`
    const old = await deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    if (!old) throw new Error('구형 고정 문서 fixture가 필요합니다.')
    const oldBytes = JSON.stringify(old)
    const caseRevision = await deps.unitOfWork.readSnapshot((tx) =>
      tx.cases.getRevision(scope, old.caseRevisionId),
    )
    if (!caseRevision) throw new Error('고정 case revision이 필요합니다.')
    const body = {
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      expectedCaseRevisionId: old.caseRevisionId,
      expectedCostBasis: caseRevision.costBasis,
    }
    const counts = async () =>
      (
        await fixture.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) as revisions, (select count(*) from enterprise_decision_evaluations) as evaluations, (select count(*) from audit_events) as audits',
        )
      ).rows
    const key = randomUUID()
    const queued = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(`${base}/supply-chain-analyses`, 'POST', body, key),
      params,
    )
    expect(queued.status, logs.join('\n')).toBe(202)
    const job = queued.body as DecisionAnalysisJobView
    expect(job.input).toMatchObject({
      format: 'token-supply-chain-draft',
      version: 1,
      evaluationRunId: null,
      analysisKind: 'supply_chain_comparison',
    })
    const stored = await deps.unitOfWork.readSnapshot(async (tx) => {
      const identity = await tx.workflow!.getById(scope, job.jobId)
      return identity?.currentRevisionId
        ? tx.workflow!.getRevision(scope, identity.currentRevisionId)
        : null
    })
    expect(stored).toMatchObject({
      schemaVersion: 2,
      evaluationRunId: null,
      fields: { input: job.input },
    })
    const queuedCounts = await counts()
    const replay = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(`${base}/supply-chain-analyses`, 'POST', body, key),
      params,
    )
    expect((replay.body as DecisionAnalysisJobView).jobId).toBe(job.jobId)
    expect(await counts()).toEqual(queuedCounts)
    const badCas = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(
        `${base}/supply-chain-analyses`,
        'POST',
        { ...body, expectedCaseRevisionId: randomUUID() },
        randomUUID(),
      ),
      params,
    )
    expect(badCas.status).toBe(404)
    expect(await counts()).toEqual(queuedCounts)
    const jobParams = { ...params, jobId: job.jobId }
    const jobPath = `/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${job.jobId}`
    const completedResponse = await callRoute(
      jobs.analysisJobsRun,
      fixture.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
      jobParams,
    )
    expect(completedResponse.status, logs.join('\n')).toBe(200)
    const completed = completedResponse.body as DecisionAnalysisJobView
    expect(completed.state).toBe('completed')
    if (completed.result?.version !== 2)
      throw new Error(`결과2가 필요합니다: ${JSON.stringify(completed)}`)
    expect(parseDecisionAnalysisJobResult(completed.result)).toEqual(completed.result)
    const document = completed.result.output.document
    const freezeBody = {
      ...body,
      expectedCostBasis: undefined,
      completedJobId: job.jobId,
      expectedInputHash: job.inputHash,
      expectedResultHash: completed.result.resultHash,
      expectedProjectionHash: document.projectionHash,
      expectedSourceManifestHash: document.sourceManifestHash,
    }
    const freezeKey = randomUUID()
    const frozenResponse = await callRoute(
      routes.supplyChainFreeze,
      fixture.f.request(`${base}/evaluations/workflow/supply-chain`, 'POST', freezeBody, freezeKey),
      params,
    )
    expect(frozenResponse.status, logs.join('\n')).toBe(201)
    const frozen = frozenResponse.body as StoredSupplyChainEvaluation
    expect(frozen.document).toMatchObject({
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      inputManifest: { receipt: { jobId: job.jobId }, input: { evaluationRunId: null } },
    })
    const frozenCounts = await counts()
    const duplicate = await callRoute(
      routes.supplyChainFreeze,
      fixture.f.request(`${base}/evaluations/workflow/supply-chain`, 'POST', freezeBody, freezeKey),
      params,
    )
    expect(duplicate.body).toEqual(frozen)
    expect(await counts()).toEqual(frozenCounts)
    const reopened = createDecisionAnalysisServices(deps)
    expect(
      await reopened.readSupplyChain.execute(fixture.context, {
        scope,
        caseId,
        evaluationRunId: frozen.id,
      }),
    ).toEqual(frozen)
    expect(await counts()).toEqual(frozenCounts)
    expect(
      JSON.stringify(
        await deps.unitOfWork.readSnapshot((tx) =>
          tx.evaluations.getWorkflowById(scope, evaluationRunId),
        ),
      ),
    ).toBe(oldBytes)
    const badFreeze = await callRoute(
      routes.supplyChainFreeze,
      fixture.f.request(
        `${base}/evaluations/workflow/supply-chain`,
        'POST',
        { ...freezeBody, expectedResultHash: 'f'.repeat(64) },
        randomUUID(),
      ),
      params,
    )
    expect(badFreeze.status).toBe(409)
    expect(await counts()).toEqual(frozenCounts)
    const decisionRoutes = createEnterpriseDecisionRoutes(deps)
    const current = await deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getCurrentDecisionRecord(scope, caseId),
    )
    const recordBody = {
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      expectedCaseRevisionId: old.caseRevisionId,
      evaluationRunId: frozen.id,
      expectedCurrentDecisionRecordId: current?.id ?? null,
      selectionType: 'defer',
      selectedAlternativeRevisionId: null,
      reason: '합성 자료의 미확인 조건을 먼저 확인합니다.',
      conditions: [],
    }
    const selectionCounts = await counts()
    const pendingSelect = await callRoute(
      decisionRoutes.decisionRecord,
      fixture.f.request(
        `${base}/decisions`,
        'POST',
        {
          ...recordBody,
          selectionType: 'select',
          selectedAlternativeRevisionId: document.rows[0]!.alternativeRevisionId,
        },
        randomUUID(),
      ),
      params,
    )
    expect(pendingSelect.status).toBe(409)
    expect(await counts()).toEqual(selectionCounts)
    const recordKey = randomUUID()
    const deferred = await callRoute(
      decisionRoutes.decisionRecord,
      fixture.f.request(`${base}/decisions`, 'POST', recordBody, recordKey),
      params,
    )
    expect(deferred.status, logs.join('\n')).toBe(201)
    expect(deferred.body).toMatchObject({
      evaluationRunId: frozen.id,
      evaluationContractVersion: 'token-supply-chain/1',
      selectionType: 'defer',
    })
    const deferredCounts = await counts()
    const recordReplay = await callRoute(
      decisionRoutes.decisionRecord,
      fixture.f.request(`${base}/decisions`, 'POST', recordBody, recordKey),
      params,
    )
    expect(recordReplay.body).toEqual(deferred.body)
    expect(await counts()).toEqual(deferredCounts)
    const staleRecord = await callRoute(
      decisionRoutes.decisionRecord,
      fixture.f.request(`${base}/decisions`, 'POST', recordBody, randomUUID()),
      params,
    )
    expect(staleRecord.status).toBe(409)
    const { contractVersion: _contractVersion, ...legacyRecordBody } = recordBody
    const switchedContract = await callRoute(
      decisionRoutes.decisionRecord,
      fixture.f.request(`${base}/decisions`, 'POST', legacyRecordBody, recordKey),
      params,
    )
    expect(switchedContract.status).toBe(409)
    expect(await counts()).toEqual(deferredCounts)
    const observationUow = new DrizzleEnterpriseObservationUnitOfWork(fixture.f.database.db, {
      hasher: deps.hasher,
      ids: deps.ids,
      capabilities: deps.capabilities,
      decisions: services.decisions,
    })
    const target = caseRevision.targets[0]
    if (target?.type !== 'service') throw new Error('같은 서비스의 고정 관측 참조가 필요합니다.')
    await expect(
      observationUow.readSnapshot((tx) =>
        tx.observationReferences.require(
          scope,
          target.serviceId,
          'evaluation_run',
          frozen.id,
          fixture.context,
          'read',
        ),
      ),
    ).resolves.toBeUndefined()
    const cancelQueued = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(`${base}/supply-chain-analyses`, 'POST', body, randomUUID()),
      params,
    )
    expect(cancelQueued.status).toBe(202)
    const cancelJob = cancelQueued.body as DecisionAnalysisJobView
    const cancelled = await services.jobs.cancel(fixture.context, scope, cancelJob.jobId)
    expect(cancelled.state).toBe('cancelled')
    expect(
      (await services.jobs.run(fixture.context, scope, cancelJob.jobId, randomUUID())).result,
    ).toBeNull()
    const leaseQueued = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(`${base}/supply-chain-analyses`, 'POST', body, randomUUID()),
      params,
    )
    expect(leaseQueued.status).toBe(202)
    const leaseJob = leaseQueued.body as DecisionAnalysisJobView
    const execute = services.resolver.execute.bind(services.resolver)
    const delayed = vi
      .spyOn(services.resolver, 'execute')
      .mockImplementation(async (context, input) => {
        const output = await execute(context, input)
        now = new Date(now.getTime() + 31_000)
        return output
      })
    const expired = await services.jobs.run(fixture.context, scope, leaseJob.jobId, randomUUID())
    expect(expired.state).toBe('running')
    expect(expired.result).toBeNull()
    delayed.mockRestore()
    const retried = await services.jobs.run(fixture.context, scope, leaseJob.jobId, randomUUID())
    expect(retried.state).toBe('completed')
    expect(retried.attempt).toBe(2)
    const oldQueued = await callRoute(
      jobs.analysisJobsEnqueue,
      fixture.f.request(
        `${base}/analysis-jobs`,
        'POST',
        {
          dataMode: 'demo',
          expectedCaseRevisionId: old.caseRevisionId,
          evaluationRunId,
          evaluationFingerprint: old.document.fingerprint,
          analysisKind: 'cost_graphs',
          parameters: { axis: 'none', values: [], searchResolution: null },
        },
        randomUUID(),
      ),
      params,
    )
    expect(oldQueued.status).toBe(202)
    const oldCompleted = await services.jobs.run(
      fixture.context,
      scope,
      (oldQueued.body as DecisionAnalysisJobView).jobId,
      randomUUID(),
    )
    expect(oldCompleted.state).toBe('completed')
    expect(oldCompleted.result?.version).toBe(1)
    expect(parseDecisionAnalysisJobResult(oldCompleted.result)).toEqual(oldCompleted.result)
    const staleQueued = await callRoute(
      routes.supplyChainAnalyses,
      fixture.f.request(`${base}/supply-chain-analyses`, 'POST', body, randomUUID()),
      params,
    )
    expect(staleQueued.status).toBe(202)
    const view = await services.decisions.read(fixture.context, { scope, caseId })
    const revision = view.revision
    const fields: DecisionCaseFieldsDto = {
      name: revision.name,
      purpose: `${revision.purpose} 재검토`,
      decisionType: revision.decisionType,
      ownerRole: revision.ownerRole,
      targets: revision.targets,
      period: revision.period,
      currency: revision.currency,
      costBasis: revision.costBasis,
      outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
      requirementRevisionId: revision.requirementRevisionId,
      costBoundaryRevisionId: revision.costBoundaryRevisionId,
      deadline: revision.deadline,
      reviewPolicyRevisionId: revision.reviewPolicyRevisionId,
      constraints: revision.constraints,
      baselineKey:
        view.alternatives.find((v) => v.id === revision.baselineAlternativeRevisionId)?.id ?? null,
      candidates: view.alternatives.map((v) => ({
        key: v.id,
        alternativeId: v.entityId,
        name: v.name,
        changeType: v.changeType,
        period: v.period,
        costCoverage: v.costCoverage,
        missingCostFields: v.missingCostFields,
        qualityRatio: v.qualityRatio,
        outcome: v.outcome,
        assumptions: v.assumptions,
        evidence: v.evidence,
        serverResolvedOrigin: {
          syntheticDependency: v.syntheticDependency,
          outcomeConfidence: v.outcome.status === 'calculated' ? v.outcome.confidence : null,
          economicEventIds: v.components.map((component) =>
            component.costLines.map((line) => line.economicEventId),
          ),
          appliedEffectRefs: v.components.map((component) => component.appliedEffectRefs),
          costLineProvenances: v.components.map((component) =>
            component.costLines.map((line) => line.provenance),
          ),
        },
        components: v.components.map((component) => ({
          target: component.target,
          execution: component.execution,
          period: component.period,
          humanMinutes: component.humanMinutes,
          costLines: component.costLines.map((line) => ({
            economicEventKey: line.economicEventId,
            sourceLineKey: line.sourceLineKey,
            recognitionBasis: line.recognitionBasis,
            period: line.period,
            inclusion: line.inclusion,
            exclusionReason: line.exclusionReason,
            includedInEconomicEventKey: line.includedInEconomicEventId,
            cost: line.cost,
          })),
        })),
      })),
    }
    await services.decisions.revise(
      { ...fixture.context, now },
      {
        scope,
        caseId,
        expectedRevisionId: revision.id,
        expectedGeneration: view.decisionCase.generation,
        fields,
        logicalCommandId: randomUUID(),
      },
    )
    const editCounts = await counts()
    await expect(
      services.jobs.run(
        fixture.context,
        scope,
        (staleQueued.body as DecisionAnalysisJobView).jobId,
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(await counts()).toEqual(editCounts)
    expect(
      await reopened.readSupplyChain.execute(fixture.context, {
        scope,
        caseId,
        evaluationRunId: frozen.id,
      }),
    ).toEqual(frozen)
    await fixture.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID],
    )
    const deniedCounts = await counts()
    expect(
      await reopened.readSupplyChain.execute(fixture.context, {
        scope,
        caseId,
        evaluationRunId: frozen.id,
      }),
    ).toEqual(frozen)
    const deniedReplay = await callRoute(
      routes.supplyChainFreeze,
      fixture.f.request(`${base}/evaluations/workflow/supply-chain`, 'POST', freezeBody, freezeKey),
      params,
    )
    expect(deniedReplay.status).toBe(403)
    expect(await counts()).toEqual(deniedCounts)
    await fixture.f.database.client.query(
      "update memberships set status='removed',removed_at=$3 where organization_id=$1 and user_id=$2",
      [scope.organizationId, USER_ID, now],
    )
    const removedCounts = await counts()
    await expect(
      reopened.readSupplyChain.execute(fixture.context, {
        scope,
        caseId,
        evaluationRunId: frozen.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const removedReplay = await callRoute(
      routes.supplyChainFreeze,
      fixture.f.request(`${base}/evaluations/workflow/supply-chain`, 'POST', freezeBody, freezeKey),
      params,
    )
    expect(removedReplay.status).toBe(404)
    expect(await counts()).toEqual(removedCounts)
  })
})
