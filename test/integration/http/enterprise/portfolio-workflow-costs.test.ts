import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseReviewRoutes } from '@/infrastructure/http/routes/enterprise-reviews-api'
import { DrizzleEnterpriseReviewUnitOfWork } from '@/infrastructure/db/enterprise-review-unit-of-work'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { enterpriseReviewPdfHtml } from '@/infrastructure/enterprise/enterprise-review-pdf'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import type { StoredPortfolioEvaluation } from '@/application/enterprise/ports/portfolio-repository'
import type { CurrentPortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-v1.mjs'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { canonicalJson } from '@/application/mappers/canonical-json'

describe('워크플로 실제 부분 원가의 투자조합 HTTP 고정·복원', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
  let workflow: Awaited<ReturnType<typeof fixture.workflow.execute>>
  let routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  let reports: ReturnType<typeof createEnterpriseReviewRoutes>
  let view: { identity: { id: string }; revision: { id: string } }
  let fixed: StoredPortfolioEvaluation
  const key = randomUUID()
  const base = () => `/api/organizations/${fixture.input.scope.organizationId}/enterprise`
  const params = () => ({
    organizationId: fixture.input.scope.organizationId,
    portfolioId: view.identity.id,
  })
  const preview = () =>
    callRoute(
      routes.portfolioPreview,
      fixture.f.f.request(`${base()}/portfolios/${view.identity.id}/previews`, 'POST', {
        dataMode: 'demo',
        revisionId: view.revision.id,
      }),
      params(),
    )
  const freeze = (fingerprint: string) =>
    callRoute(
      routes.portfolioFreeze,
      fixture.f.f.request(
        `${base()}/portfolios/${view.identity.id}/evaluations`,
        'POST',
        {
          dataMode: 'demo',
          revisionId: view.revision.id,
          expectedGeneration: 1,
          previewFingerprint: fingerprint,
        },
        key,
      ),
      params(),
    )
  const read = () =>
    callRoute(
      routes.portfolioEvaluationRead,
      fixture.f.f.request(
        `${base()}/portfolios/${view.identity.id}/evaluations/${fixed.id}?dataMode=demo&fingerprint=${fixed.document.fingerprint}`,
      ),
      { ...params(), evaluationRunId: fixed.id },
    )
  const report = () =>
    callRoute(
      reports.readReport,
      fixture.f.f.request(
        `${base()}/reviews/portfolio/${fixed.id}?dataMode=demo&expectedFingerprint=${fixed.document.fingerprint}&projection=full`,
      ),
      {
        organizationId: fixture.input.scope.organizationId,
        reportKind: 'portfolio',
        runId: fixed.id,
      },
    )
  const counts = async () =>
    (
      await fixture.f.f.database.client.query<{
        evaluations: number
        approvals: number
        budgets: number
        audits: number
      }>(
        'select (select count(*)::int from enterprise_portfolio_evaluations) evaluations,(select count(*)::int from enterprise_portfolio_authorizations) approvals,(select count(*)::int from enterprise_budget_links) budgets,(select count(*)::int from audit_events) audits',
      )
    ).rows[0]!
  beforeAll(async () => {
    fixture = await createDecisionModelWorkflowFixture()
    const f = fixture.f
    workflow = await fixture.workflow.execute(f.context, fixture.input, f.clock)
    const baseline = workflow.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
    const alternative = workflow.document.result.alternativeResults.find(
      (row) => row.alternativeRevisionId !== baseline,
    )!
    const period = workflow.document.result.inputManifest.comparisonScope.period
    const deps = {
      ...f.deps,
      capabilities: enterpriseCapabilities({ ...f.deps.capabilities, portfolios: true }),
    }
    routes = createEnterpriseInvestmentRoutes(deps)
    reports = createEnterpriseReviewRoutes({
      ...deps,
      unitOfWork: new DrizzleEnterpriseReviewUnitOfWork(f.f.database.db),
      cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(119)),
      authorizationNow: () => f.context.now,
    })
    const choiceId = randomUUID()
    const created = await callRoute(
      routes.portfolioCreate,
      f.f.request(`${base()}/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: {
          name: '합성 시연의 실제 고정 모델 원가 조합',
          purpose: '워크플로 부분 원가 참조 검증',
          period,
          currency: 'KRW',
          baselineRevisionId: null,
          choices: [
            {
              id: choiceId,
              caseRevisionId: workflow.caseRevisionId,
              alternativeRevisionId: alternative.alternativeRevisionId,
              evaluationRunId: workflow.id,
              evaluationFingerprint: workflow.document.fingerprint,
              startsAt: period.start,
              readyAt: period.start,
              scale: '1',
              laborRoleId: 'reviewer',
              required: false,
              dependsOnChoiceIds: [],
              exclusiveGroupId: null,
              resourceUsageRevisionIds: [],
            },
          ],
          selectedChoiceIds: [choiceId.toUpperCase()],
          resourcePoolRevisionIds: [],
          constraints: [],
        },
      }),
      { organizationId: fixture.input.scope.organizationId },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    view = created.body as typeof view
  }, 60_000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await fixture?.f.close()
  })
  it('실제 E1 원가로 preview·freeze하고 component를 더하지 않으며 현금은 미확인입니다', async () => {
    const result = await preview()
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    const document = result.body as CurrentPortfolioEvaluationDocument
    expect(document.version).toBe(2)
    expect(document.result.inputManifest.workflowCostOverlays).toHaveLength(1)
    const source = workflow.document.result.alternativeResults.find(
      (row) =>
        row.alternativeRevisionId ===
        document.result.inputManifest.workflowCostOverlays[0]!.alternativeRevisionId,
    )!
    expect(document.result.costs.period_cost).toEqual(source.totalCost)
    expect(source.totalCost.status).toBe('unknown')
    if (source.totalCost.status !== 'unknown') throw new Error('부분 비용 fixture가 필요합니다.')
    expect(Number(source.totalCost.knownPartial?.amount)).toBeGreaterThan(0)
    const overlay = document.result.inputManifest.workflowCostOverlays[0]!
    expect(overlay).toMatchObject({
      evaluationRunId: workflow.id,
      evaluationFingerprint: workflow.document.fingerprint,
      inputManifestHash: workflow.document.inputManifestHash,
      resultHash: workflow.document.resultHash,
    })
    expect(overlay.tcaInputs.length).toBeGreaterThan(0)
    for (const pin of overlay.tcaInputs) {
      const original = workflow.document.result.inputManifest.tcaInputs.find(
        (row) => row.runId === pin.runId,
      )!
      expect(pin).toMatchObject(original)
      const ledger = await fixture.f.unitOfWork.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(fixture.input.scope, pin.ledgerRevisionId),
      )
      expect(ledger?.payloadHash).toBe(pin.ledgerHash)
      expect(pin.economicEventIds).toEqual(
        [...new Set(ledger!.lines.map((row) => row.economicEventId))].sort(),
      )
    }
    expect(document.result.costScope).toBe('direct_only')
    expect(document.result.costs.cash.status).toBe('unknown')
    expect(document.result.claimEligibility.realizedRoi).toBe(false)
    const stored = await freeze(document.fingerprint)
    expect(stored.status, JSON.stringify(stored.body)).toBe(201)
    fixed = stored.body as StoredPortfolioEvaluation
    const audit = await fixture.f.f.database.client.query<{ details: { schemaVersion: number } }>(
      "select details from audit_events where action='enterprise.portfolio_evaluated' and target_id=$1",
      [fixed.id],
    )
    expect(audit.rows).toHaveLength(1)
    expect(audit.rows[0]!.details.schemaVersion).toBe(2)
    const csv = await routes.portfolioExport(
      fixture.f.f.request(
        `${base()}/portfolios/${view.identity.id}/evaluations/${fixed.id}/export`,
        'POST',
        { dataMode: 'demo', fingerprint: fixed.document.fingerprint, format: 'csv' },
      ),
      { params: Promise.resolve({ ...params(), evaluationRunId: fixed.id }) },
    )
    expect(csv.status).toBe(200)
    const csvText = await csv.text()
    expect(csv.headers.get('X-Evaluation-Fingerprint')).toBe(fixed.document.fingerprint)
    expect(csvText).toContain(`"period_cost","unknown","${source.totalCost.knownPartial!.amount}"`)
    const before = await counts()
    expect((await freeze(document.fingerprint)).body).toEqual(fixed)
    expect(await counts()).toEqual(before)
    expect((await read()).body).toEqual(fixed)
    expect((await report()).status).toBe(200)
    const rendered = (await report()).body as EnterpriseReviewReport
    expect(rendered.document).toEqual(fixed.document)
    expect(enterpriseReviewPdfHtml(rendered)).toContain('확인 부분합')
    expect(await counts()).toEqual(before)
    expect(before.approvals).toBe(0)
    expect(before.budgets).toBe(0)
    const originalRead = fixture.f.unitOfWork.readSnapshot.bind(fixture.f.unitOfWork)
    let readSnapshots = 0
    const membershipHook: typeof fixture.f.unitOfWork.readSnapshot = async (work) => {
      const snapshot = ++readSnapshots
      const value = await originalRead(work)
      if (snapshot === 1)
        await fixture.f.f.database.client.query(
          "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
          [fixture.input.scope.organizationId, USER_ID],
        )
      return value
    }
    const membershipSpy = vi
      .spyOn(fixture.f.unitOfWork, 'readSnapshot')
      .mockImplementation(membershipHook)
    try {
      expect((await read()).status).toBe(403)
      expect(readSnapshots).toBe(2)
      expect(await counts()).toEqual(before)
    } finally {
      membershipSpy.mockRestore()
      await fixture.f.f.database.client.query(
        "update memberships set roles=array['admin'] where organization_id=$1 and user_id=$2",
        [fixture.input.scope.organizationId, USER_ID],
      )
    }
    await fixture.f.f.database.client.query(
      "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
      [fixture.input.scope.organizationId, USER_ID],
    )
    try {
      expect((await read()).status).toBe(403)
      expect((await report()).status).toBe(403)
      expect(await counts()).toEqual(before)
    } finally {
      await fixture.f.f.database.client.query(
        "update memberships set roles=array['admin'] where organization_id=$1 and user_id=$2",
        [fixture.input.scope.organizationId, USER_ID],
      )
    }
  }, 30_000)
  it('원문을 다시 해시해도 부분 금액·완전성·native pin·부모 사건 변조는 SQL에서 거부합니다', async () => {
    if (fixed.document.version !== 2) throw new Error('version 2 fixture가 필요합니다.')
    const source = fixed.document
    const mutations: readonly ((document: CurrentPortfolioEvaluationDocument) => void)[] = [
      (document) => {
        const cost = document.result.costs.period_cost
        if (cost.status !== 'unknown' || !cost.knownPartial) throw new Error('부분 금액 필요')
        Object.assign(cost.knownPartial, { amount: '1' })
      },
      (document) => {
        const cost = document.result.costs.period_cost
        if (cost.status !== 'unknown' || !cost.knownPartial) throw new Error('부분 금액 필요')
        Object.assign(cost.knownPartial, { amount: '999999999999' })
      },
      (document) => {
        const cost = document.result.costs.period_cost
        if (cost.status !== 'unknown' || !cost.knownPartial) throw new Error('부분 금액 필요')
        Object.assign(document.result.costs, {
          period_cost: { status: 'calculated', value: cost.knownPartial },
        })
      },
      (document) => {
        Object.assign(document.result.inputManifest.workflowCostOverlays[0]!.tcaInputs[0]!, {
          ledgerHash: '0'.repeat(64),
        })
      },
      (document) => {
        Object.assign(document.result.inputManifest.workflowCostOverlays[0]!.tcaInputs[0]!, {
          includedInEconomicEventIds: [randomUUID()],
        })
      },
    ]
    const before = await counts()
    for (const mutate of mutations) {
      const document = structuredClone(source)
      mutate(document)
      const inputManifestHash = await fixture.f.deps.hasher.sha256Hex(
        canonicalJson(document.result.inputManifest),
      )
      const resultHash = await fixture.f.deps.hasher.sha256Hex(canonicalJson(document.result))
      const fingerprint = await fixture.f.deps.hasher.sha256Hex(
        canonicalJson({
          engineVersion: document.engineVersion,
          engineArtifactHash: document.engineArtifactHash,
          inputManifestHash,
          resultHash,
        }),
      )
      Object.assign(document, { inputManifestHash, resultHash, fingerprint })
      await expect(
        fixture.f.f.database.client.query(
          'insert into enterprise_portfolio_evaluations(id,organization_id,data_mode,portfolio_revision_id,fingerprint,input_manifest_hash,result_hash,format,version,engine_version,created_at,created_by,payload) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)',
          [
            randomUUID(),
            fixed.organizationId,
            fixed.dataMode,
            fixed.portfolioRevisionId,
            fingerprint,
            inputManifestHash,
            resultHash,
            document.format,
            document.version,
            document.engineVersion,
            fixed.createdAt,
            fixed.createdBy,
            JSON.stringify(document),
          ],
        ),
      ).rejects.toThrow()
    }
    expect(await counts()).toEqual(before)
  }, 30000)
  it('공개 처리권만 회수하면 기존 고정 GET·보고는 유지하고 새 preview와 동일키 freeze도 거부합니다', async () => {
    const f = fixture.f
    const plan = preparePublishedPublicEconomicSources().find(
      (row) => row.revisionId === 'gemini-api-2026-10-11',
    )!
    const source = f.planning.publicSources.find((row) => row.revisionId === plan.revisionId)!
    await new ReviewEnterpriseSourceRights({
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }).execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: source.rights.id, generation: 1 },
    )
    const before = await counts()
    expect((await read()).status).toBe(200)
    expect((await report()).status).toBe(200)
    expect((await preview()).status).toBe(403)
    expect((await freeze(fixed.document.fingerprint)).status).toBe(403)
    expect(await counts()).toEqual(before)
  }, 30_000)
  it('첫 읽기 종료 후 원천 읽기권을 회수하면 마지막 snapshot이 고정 GET과 보고를 거부합니다', async () => {
    const f = fixture.f
    const plan = preparePublishedPublicEconomicSources().find(
      (row) => row.revisionId === 'gemini-api-2026-10-11',
    )!
    const source = f.planning.publicSources.find((row) => row.revisionId === plan.revisionId)!
    const original = f.unitOfWork.readSnapshot.bind(f.unitOfWork)
    let calls = 0
    const hook: typeof f.unitOfWork.readSnapshot = async (work) => {
      const snapshot = ++calls
      const value = await original(work)
      if (snapshot === 1) {
        const control = await original((tx) =>
          tx.evidence.getSourceControl({ scope: 'public' }, source.source.source.id),
        )
        if (!control?.currentRightsRevisionId) throw new Error('현재 권리 없음')
        await new ReviewEnterpriseSourceRights({
          uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
          clock: f.clock,
          ids: f.deps.ids,
          hasher: f.deps.hasher,
        }).execute(
          f.context.actor,
          { scope: 'public' },
          source.source.source.id,
          {
            ...plan.rights,
            permissions: { ...plan.rights.permissions, read: 'denied', process: 'denied' },
          },
          { revisionId: control.currentRightsRevisionId, generation: control.rightsGeneration },
        )
      }
      return value
    }
    const spy = vi.spyOn(f.unitOfWork, 'readSnapshot').mockImplementation(hook)
    try {
      expect((await read()).status).toBe(403)
      expect(calls).toBe(2)
    } finally {
      spy.mockRestore()
    }
    const before = await counts()
    expect((await report()).status).toBe(403)
    expect(await counts()).toEqual(before)
  }, 30_000)
})

describe('기존 v1 포트폴리오 SQL 원문 보존', () => {
  it('보관 계산으로 만든 기존 문서를 신규 repository와 HTTP GET에서 그대로 읽습니다', async () => {
    const f = await createInvestmentFixture('KRW', 'demo')
    try {
      const input = await f.dependencies.unitOfWork.readSnapshot(async (tx) => ({
        portfolio: f.portfolio,
        alternatives: await tx.cases.listAlternativeRevisions(f.scope, f.choice.caseRevisionId),
        resources: [],
        usages: [],
        decisionDocuments: [
          {
            evaluationRunId: f.choice.evaluationRunId,
            document: (await tx.evaluations.getById(f.scope, f.choice.evaluationRunId))!.document,
          },
        ],
      }))
      const document = await evaluateArchivedPortfolioReview(input, f.dependencies.hasher)
      const fixed = {
        ...f.scope,
        id: randomUUID(),
        portfolioRevisionId: f.portfolio.id,
        createdAt: new Date(f.time).toISOString(),
        createdBy: USER_ID,
        document,
      }
      await f.database.db.transaction(async (tx) => {
        const repo = new DrizzleEnterprisePortfolioRepository(
          tx as unknown as PlatformDatabase,
          true,
        )
        await repo.insert(f.identity)
        await repo.saveRevision(f.scope, {
          revision: f.portfolio,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
        await repo.insertEvaluation(fixed)
      })
      const routes = createEnterpriseInvestmentRoutes({
        ...f.dependencies,
        idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
        requestNow: () => new Date(f.time),
      })
      const url = `/api/organizations/${f.scope.organizationId}/enterprise/portfolios/${f.identity.id}/evaluations/${fixed.id}?dataMode=demo&fingerprint=${document.fingerprint}`
      const response = await callRoute(routes.portfolioEvaluationRead, f.request(url), {
        organizationId: f.scope.organizationId,
        portfolioId: f.identity.id,
        evaluationRunId: fixed.id,
      })
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      expect(response.body).toEqual(fixed)
      expect(document.version).toBe(1)
      expect('workflowCostOverlays' in document.result.inputManifest).toBe(false)
    } finally {
      await f.database.close()
    }
  }, 60000)
})
