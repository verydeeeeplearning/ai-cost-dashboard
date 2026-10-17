import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractAnalysisCases } from '@/infrastructure/enterprise/presentation-contract-analysis-seed'
import { seedPresentationRenewalCase } from '@/infrastructure/enterprise/presentation-renewal-seed'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import { createDecisionHomeRoute } from '@/infrastructure/http/routes/enterprise-decision-home-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'

describe('갱신 기한 전·경과와 보류의 정상 저장 경로', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('현재 시각으로 검토를 열고 기한·보류·해지 미확인을 별도로 유지한다', async () => {
    const requestNow = () => new Date()
    const deps = { ...f.deps, requestNow, currentAccess: f.evidenceDeps.currentAccess }
    const observationDeps = { ...f.observationDeps, requestNow }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow,
      clock: { now: () => requestNow().toISOString() },
    }
    const raw = await seedPresentationContractCases(deps, evidenceDeps, f.input)
    const contracts = await seedPresentationContractAnalysisCases(deps, evidenceDeps, {
      ...f.input,
      contracts: raw,
    })
    const input = { ...f.input, contracts }
    const value = await seedPresentationRenewalCase(deps, observationDeps, evidenceDeps, input)
    expect(value.catalogKey).toBe('CS-E06')
    expect(value.variants).toHaveLength(2)
    const upcoming = value.variants.find((row) => row.key === 'upcoming')!
    const overdue = value.variants.find((row) => row.key === 'overdue')!
    expect(upcoming.workItem).toMatchObject({
      state: 'open',
      dueAt: '2026-10-30T08:00:00.000Z',
      priority: { reasonCodes: ['UPCOMING_DUE'] },
      sourcesVisibility: 'complete',
    })
    expect(overdue.workItem).toMatchObject({
      state: 'waiting',
      dueAt: '2026-10-15T08:00:00.000Z',
      deferUntil: '2026-11-02T00:00:00.000Z',
      priority: { reasonCodes: ['OVERDUE'] },
      reason: '해지 조건과 갱신 견적을 확인할 때까지 실행을 보류합니다.',
      sourcesVisibility: 'complete',
    })
    for (const row of value.variants) {
      expect(row.contract.revision).toMatchObject({
        status: 'hypothesis',
        executedAt: null,
        termination: 'unknown',
      })
      expect(row.selection).toMatchObject({
        selectionType: 'defer',
        selectedAlternativeRevisionId: null,
        reason: '해지 조건과 갱신 견적을 확인할 때까지 실행을 보류합니다.',
      })
      expect(row.evaluation.document.result).toMatchObject({
        selectionRecommended: false,
        fullTcaRanking: null,
      })
      expect(
        row.evaluation.document.result.alternativeResults.some(
          (candidate) => candidate.costs.cash.status === 'unknown',
        ),
      ).toBe(true)
    }
    expect(upcoming.contract.identity.id).toBe(overdue.contract.identity.id)
    expect(upcoming.contract.revision.parentRevisionId).toBe(overdue.contract.revision.id)
    const count = async () =>
      (
        await f.database.client.query<{
          cases: number
          contracts: number
          contract_revisions: number
          workflow_evaluations: number
          audits: number
          workflow_revisions: number
        }>(
          'select (select count(*)::int from enterprise_decision_cases) cases,(select count(*)::int from enterprise_commercial_contracts) contracts,(select count(*)::int from enterprise_commercial_contract_revisions) contract_revisions,(select count(*)::int from enterprise_decision_evaluations) workflow_evaluations,(select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_workflow_revisions) workflow_revisions',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({
      cases: 2,
      contracts: 8,
      contract_revisions: 18,
      workflow_evaluations: 2,
    })
    expect(await seedPresentationRenewalCase(deps, observationDeps, evidenceDeps, input)).toEqual(
      value,
    )
    expect(await count()).toEqual(before)
    const { organizationId } = f.input,
      base = `/api/organizations/${organizationId}/enterprise`
    const homeRoute = createDecisionHomeRoute(observationDeps)
    const all = await callRoute(
      homeRoute,
      f.request(`${base}/views/decision-home?dataMode=demo&filter=all&limit=50`),
      { organizationId },
    )
    expect(all.status).toBe(200)
    const home = all.body as DecisionHomeDto
    expect(home.workItems.summary).toMatchObject({ all: 2, overdue: 1 })
    for (const row of value.variants)
      expect(home.caseLinks[row.workItem.workItemId]).toMatchObject({
        caseId: row.caseId,
        evaluationRunId: row.evaluation.id,
      })
    const filtered = await callRoute(
      homeRoute,
      f.request(`${base}/views/decision-home?dataMode=demo&filter=overdue&limit=50`),
      { organizationId },
    )
    expect((filtered.body as DecisionHomeDto).workItems.items.map((row) => row.workItemId)).toEqual(
      [overdue.workItem.workItemId],
    )
    expect(await count()).toEqual(before)
    const works = createDecisionWorkItemRoutes(observationDeps)
    expect(
      await callRoute(
        works.manage,
        f.request(`${base}/work-items/${overdue.workItem.workItemId}/manage`, 'POST', {
          dataMode: 'demo',
          expectedRevisionId: overdue.initialWorkItemRevisionId,
          expectedGeneration: 1,
          command: { kind: 'state', state: 'in_progress' },
          reason: '오래된 개정을 덮어쓰지 않습니다.',
        }),
        { organizationId, workItemId: overdue.workItem.workItemId },
      ),
    ).toMatchObject({ status: 409 })
    expect(
      await callRoute(
        works.manage,
        f.request(`${base}/work-items/${upcoming.workItem.workItemId}/manage`, 'POST', {
          dataMode: 'demo',
          expectedRevisionId: upcoming.workItem.revisionId,
          expectedGeneration: upcoming.workItem.generation,
          command: { kind: 'defer', deferUntil: '2026-10-01T00:00:00+09:00' },
          reason: '지난 시각의 보류 거부',
        }),
        { organizationId, workItemId: upcoming.workItem.workItemId },
      ),
    ).toMatchObject({ status: 409 })
    expect(await count()).toEqual(before)
    const caseRoutes = createEnterpriseDecisionRoutes(deps)
    expect(
      await callRoute(
        caseRoutes.decisionRecordRead,
        f.request(
          `${base}/decision-cases/${overdue.caseId}/decisions/${overdue.selection.id}?dataMode=demo`,
        ),
        { organizationId, caseId: overdue.caseId, recordId: overdue.selection.id },
      ),
    ).toMatchObject({ status: 200 })
    const evidence = overdue.source
    expect(
      await callRoute(
        createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${evidence.source.id}/rights`, 'POST', {
          context: evidence.evidence.context,
          expected: { revisionId: evidence.rights.id, generation: evidence.rights.revisionNo },
          review: {
            evidenceLocation: evidence.rights.evidenceLocation,
            permissions: { ...evidence.rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: evidence.rights.attribution,
            restrictions: [],
          },
        }),
        { sourceRevisionId: evidence.source.id },
      ),
    ).toMatchObject({ status: 201 })
    expect(
      await callRoute(
        works.manage,
        f.request(`${base}/work-items/${overdue.workItem.workItemId}/manage`, 'POST', {
          dataMode: 'demo',
          expectedRevisionId: overdue.workItem.revisionId,
          expectedGeneration: overdue.workItem.generation,
          command: { kind: 'state', state: 'in_progress' },
          reason: '처리 권리 회수 뒤 새 상태 전이를 차단합니다.',
        }),
        { organizationId, workItemId: overdue.workItem.workItemId },
      ),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(
      await callRoute(
        works.read,
        f.request(`${base}/work-items/${overdue.workItem.workItemId}?dataMode=demo`),
        { organizationId, workItemId: overdue.workItem.workItemId },
      ),
    ).toMatchObject({ status: 200, body: { item: { state: 'waiting', canManage: false } } })
    await f.role('viewer')
    await expect(
      seedPresentationRenewalCase(deps, observationDeps, evidenceDeps, input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await count()).toMatchObject({ ...before, audits: before!.audits + 1 })
  }, 120000)
})
