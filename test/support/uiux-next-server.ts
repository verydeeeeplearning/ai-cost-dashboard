import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createUiV6V7Fixture, crossContext, crossScope } from './enterprise-ui-v6v7-fixture'
import { createProjectHttpFixture } from './project-http'
import { createTokenSupplyChainDemoJourney } from './token-supply-chain-demo-journey'
import { seedUiFinal } from './enterprise-ui-final-seed'
import { syntheticScenario } from './application'
import { callRoute } from './http'
import { installUiNextHttpRuntime, readUiNextHttpRuntime } from './enterprise-ui-next-http-runtime'
import { ORG_ID, USER_ID } from './platform-db'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { ReadDecisionEvaluationOptions } from '@/application/enterprise/use-cases/read-decision-evaluation-options'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ManageDecisionReview } from '@/application/enterprise/use-cases/manage-decision-review'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'

/** 기존 S·현대 화면을 같은 합성 DB와 실제 Next route.ts에서 확인하는 전용 서버입니다. */
async function main() {
  assert.equal(process.env.ENTERPRISE_UIUX_NEXT_PREVIEW, 'true')
  const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
  assert.match(runId ?? '', /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
  const port = 3201,
    origin = `http://localhost:${port}`,
    requestAt = new Date()
  const out = resolve(
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013',
    `server-${runId}`,
  )
  await mkdir(out, { recursive: true })
  await writeFile(
    resolve(out, 'server-identity.json'),
    JSON.stringify({ runId, pid: process.pid, port, origin, createdAt: requestAt.toISOString() }),
    { flag: 'wx' },
  )
  const fixture = await createUiV6V7Fixture()
  let databaseClosed = false,
    databaseCloseCount = 0
  const closeDatabase = async () => {
    if (databaseClosed) return
    databaseClosed = true
    await fixture.close()
    databaseCloseCount++
  }
  try {
    const projectFixture = await createProjectHttpFixture(undefined, {
      database: fixture.database,
      initializeIdentity: false,
    })
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.database.db)
    const capabilities = enterpriseCapabilities({
      services: true,
      decisions: true,
      decision_evaluations: true,
      portfolios: true,
      resources: true,
      commercial_contracts: true,
      operations: true,
      workload_mappings: true,
      measurements: true,
      values: true,
      revenue: true,
      tca: true,
    })
    const deps = {
      ...projectFixture.deps,
      unitOfWork,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(fixture.database.db),
      capabilities,
      requestNow: () => crossContext.now,
      idempotency: { ...projectFixture.deps.idempotency, unitOfWork },
    }
    const cost = await fixture.seedLedger()
    const scenario = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...crossScope,
        boundaryRevisionId: cost.boundary.id,
        boundaryHash: cost.boundary.payloadHash,
        ledgerRevisionId: cost.ledger.id,
        ledgerHash: cost.ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
      },
    })
    const tcaPreview = await new TcaEvaluations(deps).preview(crossContext, scenario)
    const initialTca = await unitOfWork.writeSnapshot((tx) =>
      new TcaEvaluations(deps).freeze(
        crossContext,
        { scenario, previewFingerprint: tcaPreview.fingerprint },
        tx,
      ),
    )
    const value = await new Observations(fixture.dependencies).revise(crossContext, {
      scope: crossScope,
      fields: fixture.valueFields(),
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const finalSeed = await seedUiFinal(fixture, deps, cost)
    const journey = await createTokenSupplyChainDemoJourney({
      requestAt,
      projectFixture,
      caseNameSuffix: '',
    })
    assert.equal(journey.fixture.database, fixture.database, '두 시연은 같은 DB만 사용해야 합니다.')
    const secondCase = journey.cases[0]!
    const mixedPortfolioFields = {
      ...finalSeed.portfolioFields,
      choices: [
        ...finalSeed.portfolioFields.choices,
        {
          ...finalSeed.portfolioFields.choices[0]!,
          id: randomUUID(),
          caseRevisionId: secondCase.caseRevisionId,
          alternativeRevisionId: secondCase.alternativeRevisionId,
          evaluationRunId: secondCase.frozen.id,
          evaluationFingerprint: secondCase.frozen.document.fingerprint,
          dependsOnChoiceIds: [],
          resourceUsageRevisionIds: [],
        },
      ],
    }
    const mixedAttempt = await callRoute(
      createEnterpriseInvestmentRoutes(deps).portfolioCreate,
      projectFixture.request(`/api/organizations/${ORG_ID}/enterprise/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: mixedPortfolioFields,
      }),
      { organizationId: ORG_ID },
    )
    await writeFile(
      resolve(out, 'mixed-portfolio-probe.json'),
      JSON.stringify(
        {
          purpose: 'previous-fixture-422-cause',
          syntheticOnly: true,
          status: mixedAttempt.status,
          body: mixedAttempt.body,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    )
    const choiceTemplate = finalSeed.portfolioFields.choices[0]!
    const candidateChoices = [choiceTemplate]
    const portfolioCandidates = [
      {
        caseId: finalSeed.decision.decisionCase.id,
        evaluationRunId: choiceTemplate.evaluationRunId,
        fingerprint: choiceTemplate.evaluationFingerprint,
      },
    ]
    const candidateCommands = new EnterpriseDecisions(deps)
    for (const name of ['합성 문서 접수 검토', '합성 보고서 작성 검토', '합성 상품 문의 검토']) {
      const candidate = await candidateCommands.create(crossContext, {
        scope: crossScope,
        logicalCommandId: randomUUID(),
        fields: { ...finalSeed.decisionFields, name },
      })
      const evaluationTarget = {
        scope: crossScope,
        caseId: candidate.decisionCase.id,
        expectedCaseRevisionId: candidate.revision.id,
      }
      const candidatePreview = await candidateCommands.preview(crossContext, evaluationTarget)
      const candidateEvaluation = await candidateCommands.freeze(crossContext, {
        ...evaluationTarget,
        logicalCommandId: randomUUID(),
        previewFingerprint: candidatePreview.previewFingerprint,
      })
      candidateChoices.push({
        ...choiceTemplate,
        id: randomUUID(),
        caseRevisionId: candidate.revision.id,
        alternativeRevisionId: candidate.alternatives[1]!.id,
        evaluationRunId: candidateEvaluation.id,
        evaluationFingerprint: candidateEvaluation.document.fingerprint,
      })
      portfolioCandidates.push({
        caseId: candidate.decisionCase.id,
        evaluationRunId: candidateEvaluation.id,
        fingerprint: candidateEvaluation.document.fingerprint,
      })
    }
    const portfolioFields = { ...finalSeed.portfolioFields, choices: candidateChoices.slice(0, 2) }
    const created = await callRoute(
      createEnterpriseInvestmentRoutes(deps).portfolioCreate,
      projectFixture.request(`/api/organizations/${ORG_ID}/enterprise/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: portfolioFields,
      }),
      { organizationId: ORG_ID },
    )
    assert.equal(
      created.status,
      201,
      `S 시연 조합은 실제 저장 handler로 만들어야 합니다: ${JSON.stringify(created.body)}`,
    )
    const identity = (created.body as { identity: { id: string } }).identity
    const investments = new EnterpriseInvestments(deps)
    const portfolio = await investments.read(
      crossContext,
      { scope: crossScope, entityId: identity.id },
      'portfolio',
    )
    assert('choices' in portfolio.revision)
    const target = {
      scope: crossScope,
      portfolioId: identity.id,
      revisionId: portfolio.revision.id,
    }
    const preview = await investments.preview(crossContext, target)
    const frozen = await investments.freeze(crossContext, {
      ...target,
      expectedGeneration: portfolio.identity.generation,
      previewFingerprint: preview.fingerprint,
    })
    const comparisonFrozen = await investments.freeze(crossContext, {
      ...target,
      expectedGeneration: portfolio.identity.generation,
      previewFingerprint: preview.fingerprint,
    })
    assert.notEqual(comparisonFrozen.id, frozen.id)
    assert.equal(comparisonFrozen.document.fingerprint, frozen.document.fingerprint)
    // 같은 hash 스트레스 pair와 별개로 정상 저장한 두 개정의 상세 대상을 구별합니다.
    const distinctionFields = (name: string, choices: typeof candidateChoices) => ({
      ...finalSeed.portfolioFields,
      name,
      choices,
      selectedChoiceIds: choices.map((choice) => choice.id),
    })
    const distinctionCreated = await callRoute(
      createEnterpriseInvestmentRoutes(deps).portfolioCreate,
      projectFixture.request(`/api/organizations/${ORG_ID}/enterprise/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: distinctionFields('합성 대상 구분 · 서울 검토', candidateChoices.slice(0, 2)),
      }),
      { organizationId: ORG_ID },
    )
    assert.equal(distinctionCreated.status, 201, JSON.stringify(distinctionCreated.body))
    const distinctionId = (distinctionCreated.body as { identity: { id: string } }).identity.id
    const distinctionFirst = await investments.read(
      crossContext,
      { scope: crossScope, entityId: distinctionId },
      'portfolio',
    )
    assert('choices' in distinctionFirst.revision)
    const firstTarget = {
      scope: crossScope,
      portfolioId: distinctionId,
      revisionId: distinctionFirst.revision.id,
    }
    const firstPreview = await investments.preview(crossContext, firstTarget)
    const firstFixed = await investments.freeze(crossContext, {
      ...firstTarget,
      expectedGeneration: distinctionFirst.identity.generation,
      previewFingerprint: firstPreview.fingerprint,
    })
    const distinctionRevised = await callRoute(
      createEnterpriseInvestmentRoutes(deps).portfolioRevise,
      projectFixture.request(
        `/api/organizations/${ORG_ID}/enterprise/portfolios/${distinctionId}/revisions`,
        'POST',
        {
          dataMode: 'demo',
          fields: distinctionFields('합성 대상 구분 · 싱가포르 검토', candidateChoices.slice(2, 4)),
          expectedRevisionId: distinctionFirst.revision.id,
          expectedGeneration: distinctionFirst.identity.generation,
        },
      ),
      { organizationId: ORG_ID, portfolioId: distinctionId },
    )
    assert.equal(distinctionRevised.status, 201, JSON.stringify(distinctionRevised.body))
    const distinctionSecond = await investments.read(
      crossContext,
      { scope: crossScope, entityId: distinctionId },
      'portfolio',
    )
    assert('choices' in distinctionSecond.revision)
    const secondTarget = {
      scope: crossScope,
      portfolioId: distinctionId,
      revisionId: distinctionSecond.revision.id,
    }
    const secondPreview = await investments.preview(crossContext, secondTarget)
    const secondFixed = await investments.freeze(crossContext, {
      ...secondTarget,
      expectedGeneration: distinctionSecond.identity.generation,
      previewFingerprint: secondPreview.fingerprint,
    })
    assert.notEqual(firstFixed.id, secondFixed.id)
    assert.notEqual(firstFixed.document.fingerprint, secondFixed.document.fingerprint)
    assert.notEqual(distinctionFirst.revision.id, distinctionSecond.revision.id)
    assert.notEqual(distinctionFirst.revision.name, distinctionSecond.revision.name)
    assert.deepEqual(distinctionFirst.revision.period, distinctionSecond.revision.period)
    assert.equal(distinctionFirst.revision.choices.length, 2)
    assert.equal(distinctionSecond.revision.choices.length, 2)
    const firstCases = new Set(
      distinctionFirst.revision.choices.map((choice) => choice.caseRevisionId),
    )
    assert(
      distinctionSecond.revision.choices.every((choice) => !firstCases.has(choice.caseRevisionId)),
    )
    const distinctPortfolioPair = {
      portfolioId: distinctionId,
      first: {
        evaluationId: firstFixed.id,
        fingerprint: firstFixed.document.fingerprint,
        revisionId: distinctionFirst.revision.id,
        portfolioName: distinctionFirst.revision.name,
        period: distinctionFirst.revision.period,
        choices: distinctionFirst.revision.choices,
      },
      second: {
        evaluationId: secondFixed.id,
        fingerprint: secondFixed.document.fingerprint,
        revisionId: distinctionSecond.revision.id,
        portfolioName: distinctionSecond.revision.name,
        period: distinctionSecond.revision.period,
        choices: distinctionSecond.revision.choices,
      },
    }
    const selection = await investments.decide(crossContext, {
      scope: crossScope,
      portfolioId: identity.id,
      evaluationRunId: frozen.id,
      fingerprint: frozen.document.fingerprint,
      expectedCurrentDecisionId: null,
      disposition: 'selected',
      followUpConditions: [],
      reason: '합성 시연의 명시 선택입니다. 실제 고객 승인·지급·실현 성과가 아닙니다.',
    })
    const sBootstrap: ServerWorkspaceBootstrap = {
      ...finalSeed,
      portfolioFields,
      scenario,
      serviceId: fixture.service.entityId,
      costLedgerRevisionId: cost.ledger.id,
      valueRevisionIds: [value.revision.id],
      measurement: {
        fields: fixture.measurementFields(),
        sourceText: fixture.measurementText(),
        sourceLocation: 'upload:uiux-synthetic',
      },
    }
    // 원래 문서는 보존하고 새 ID의 합성 edge를 production insert로 저장합니다.
    const sourceEvaluationId = finalSeed.portfolioFields.choices[0]!.evaluationRunId
    const sourceEvaluation = await unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getById(crossScope, sourceEvaluationId),
    )
    assert(sourceEvaluation)
    assert.equal(sourceEvaluation.document.format, 'ai-cost-dashboard/decision-evaluation')
    const sha256 = (value: unknown) =>
      createHash('sha256').update(canonicalJson(value)).digest('hex')
    const sourceRows = async () => ({
      evaluation: (
        await fixture.database.client.query(
          'select row_to_json(e) as row from enterprise_decision_evaluations e where id=$1',
          [sourceEvaluationId],
        )
      ).rows,
      alternatives: (
        await fixture.database.client.query(
          'select row_to_json(a) as row from enterprise_decision_evaluation_alternatives a where evaluation_run_id=$1 order by alternative_revision_id',
          [sourceEvaluationId],
        )
      ).rows,
    })
    const sourceBefore = sha256(await sourceRows())
    const cloneEvaluationIds = Array.from({ length: 24 }, () => randomUUID())
    await unitOfWork.writeSnapshot(async (tx) => {
      for (const id of cloneEvaluationIds) await tx.evaluations.insert({ ...sourceEvaluation, id })
    })
    const sourceAfter = sha256(await sourceRows())
    assert.equal(sourceAfter, sourceBefore, '원래 평가와 소속 대안 링크를 변경하면 안 됩니다.')
    const exactRows = (
      await fixture.database.client.query<{
        id: string
        created_at: string
        fingerprint: string
        payload: unknown
      }>(
        'select id::text,created_at::text,fingerprint,payload from enterprise_decision_evaluations where organization_id=$1 and data_mode=$2 and case_revision_id=$3 order by created_at desc,id desc',
        [crossScope.organizationId, crossScope.dataMode, sourceEvaluation.caseRevisionId],
      )
    ).rows
    assert.equal(exactRows.length, 25)
    const documentHash = sha256(sourceEvaluation.document)
    assert(
      exactRows.every(
        (row) =>
          row.fingerprint === sourceEvaluation.document.fingerprint &&
          sha256(row.payload) === documentHash,
      ),
    )
    assert.equal(new Set(exactRows.map((row) => row.created_at)).size, 1)
    const options = new ReadDecisionEvaluationOptions(deps)
    const edgeCaseId = finalSeed.decision.decisionCase.id
    const firstPage = await options.read(crossContext, {
      scope: crossScope,
      caseId: edgeCaseId,
      limit: 20,
    })
    assert(firstPage.nextCursor)
    const secondPage = await options.read(crossContext, {
      scope: crossScope,
      caseId: edgeCaseId,
      limit: 20,
      cursor: firstPage.nextCursor,
    })
    assert.equal(firstPage.items.length, 20)
    assert.equal(secondPage.items.length, 5)
    assert.equal(secondPage.nextCursor, null)
    assert.deepEqual(
      [...firstPage.items, ...secondPage.items].map((row) => row.evaluationRunId),
      exactRows.map((row) => row.id),
    )
    const syntheticEdge = {
      kind: 'synthetic-fixed-evaluation-clones',
      customerIntegration: false,
      portfolioCandidates: portfolioCandidates.map((candidate, index) =>
        index === 0 ? { ...candidate, evaluationRunId: exactRows[0]!.id } : candidate,
      ),
      caseId: edgeCaseId,
      caseRevisionId: sourceEvaluation.caseRevisionId,
      sourceEvaluationRunId: sourceEvaluationId,
      sourceFingerprint: sourceEvaluation.document.fingerprint,
      sourceDocumentSha256: documentHash,
      sourceRowsSha256Before: sourceBefore,
      sourceRowsSha256After: sourceAfter,
      cloneEvaluationIds,
      exactSqlOrder: exactRows.map((row) => ({
        evaluationRunId: row.id,
        createdAt: row.created_at,
        fingerprint: row.fingerprint,
      })),
      preflightSourceRead: {
        method: 'ReadDecisionEvaluationOptions.read',
        pageCounts: [firstPage.items.length, secondPage.items.length],
        currentRightsChecked: true,
        httpTransportVerified: false,
      },
      seedMethod: 'EnterpriseUnitOfWork.writeSnapshot/evaluations.insert',
      meaning:
        '같은 정상 원문의 합성 평가 24개를 새 ID로 저장했습니다. 새 계산·고객 성과가 아닙니다.',
    }
    const actor = await projectFixture.deps.currentActor.current()
    const reviews = new ManageDecisionReview({
      unitOfWork: journey.observationUnitOfWork,
      hasher: deps.hasher,
      ids: deps.ids,
      capabilities,
      decisions: new EnterpriseDecisions(journey.enterpriseDependencies),
      requestNow: () => requestAt,
    })
    const reviewRequests: { caseId: string; requestId: string; workItemId: string }[] = []
    for (const item of journey.cases) {
      const review = await reviews.create(
        { actor, requestId: randomUUID(), now: requestAt },
        {
          scope: crossScope,
          caseId: item.caseId,
          contractVersion: 'token-supply-chain/1',
          evaluationRunId: item.frozen.id,
          evaluationFingerprint: item.frozen.document.fingerprint,
          ownerRole: 'admin',
          assigneeUserId: USER_ID,
          initialState: 'submitted',
          supersedes: null,
          reason: '합성 고정안의 검토 조건을 확인합니다. 실제 승인·적용과 구분합니다.',
        },
      )
      assert(review.item.workItemId)
      reviewRequests.push({
        caseId: item.caseId,
        requestId: review.item.requestId,
        workItemId: review.item.workItemId,
      })
    }
    const container = createServerContainer(
      {
        DATABASE_URL: `postgresql://postgres@localhost:${port}/isolated_fixture?sslmode=disable`,
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: fixture.database.db as unknown as PlatformDatabase, log: () => {} },
    )
    installUiNextHttpRuntime({
      container,
      database: fixture.database.db as unknown as PlatformDatabase,
      capabilities,
      containerReads: 0,
      databaseReads: 0,
      actor,
    })
    const sReferences = {
      portfolioId: identity.id,
      portfolioRevisionId: portfolio.revision.id,
      portfolioEvaluationId: frozen.id,
      portfolioFingerprint: frozen.document.fingerprint,
      comparisonEvaluationId: comparisonFrozen.id,
      comparisonFingerprint: comparisonFrozen.document.fingerprint,
      portfolioDecisionId: selection.id,
      legacyEvaluationRunId: finalSeed.portfolioFields.choices[0]!.evaluationRunId,
      portfolioPath: `/enterprise/synthetic-server/screens/portfolio?portfolio=${identity.id}&portfolioRun=${frozen.id}&portfolioFingerprint=${frozen.document.fingerprint}`,
      x01Path: `/enterprise/${ORG_ID}/portfolios/${identity.id}/decision?dataMode=demo&evaluationId=${frozen.id}&fingerprint=${frozen.document.fingerprint}`,
    }
    const bootstrap = {
      runId,
      pid: process.pid,
      origin,
      requestAt: requestAt.toISOString(),
      scope: crossScope,
      syntheticAuth: true,
      customerIntegration: false,
      publicReference: journey.publicReference,
      syntheticEdge,
      distinctPortfolioPair,
      s: sReferences,
      decisionHomePath: `/enterprise/${ORG_ID}/decision-home`,
      cases: journey.cases.map((item) => ({
        name: item.name,
        serviceId: item.serviceId,
        caseId: item.caseId,
        caseRevisionId: item.caseRevisionId,
        alternativeRevisionId: item.alternativeRevisionId,
        scenarioId: item.scenarioId,
        jobId: item.jobId,
        supplyChainEvaluationId: item.frozen.id,
        supplyChainFingerprint: item.frozen.document.fingerprint,
        decisionRecordId: item.selection.id,
        selectedAt: item.selection.recordedAt,
        executionPlanId: item.execution.planId,
        appliedAt: item.execution.observations.at(-1)?.occurredAt,
        observationEvidenceRevisionId: item.observationEvidenceRevisionId,
        workspacePath: `/enterprise/${ORG_ID}/decision-cases/${item.caseId}/workspace`,
        followupPath: `/enterprise/${ORG_ID}/decision-cases/${item.caseId}/follow-up`,
      })),
    }
    for (const item of journey.cases) {
      assert(Date.parse(item.selection.recordedAt) < requestAt.getTime())
      assert(
        item.execution.observations.every(
          (observation) => Date.parse(observation.occurredAt) < requestAt.getTime(),
        ),
      )
    }
    const { default: next } = await import('next')
    const app = next({ dev: true, dir: process.cwd(), hostname: 'localhost', port, webpack: true })
    await app.prepare()
    const handle = app.getRequestHandler()
    const requests: { path: string; method: string; status: number; durationMs: number }[] = []
    const counts = async () =>
      (
        await fixture.database.client.query(
          'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_decision_records) decisions,(select count(*)::int from enterprise_portfolio_evaluations) portfolio_evaluations,(select count(*)::int from enterprise_evidence_revisions) evidence,(select count(*)::int from enterprise_evidence_raw_blobs) captures',
        )
      ).rows[0]
    const before = await counts()
    let closing = false
    const server = createServer(async (req, res) => {
      const json = (body: unknown, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(body))
      }
      try {
        if (req.headers.host !== `localhost:${port}`) return json({ code: 'HOST_REJECTED' }, 403)
        if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== origin)
          return json({ code: 'ORIGIN_REJECTED' }, 403)
        const url = new URL(req.url ?? '/', origin)
        if (url.pathname === '/__ui-fixture/bootstrap' && req.method === 'GET')
          return json({
            ...sBootstrap,
            initialRunId: initialTca.id,
            uiux: { runId, ...sReferences },
          })
        if (url.pathname === '/__fixture/bootstrap' && req.method === 'GET') return json(bootstrap)
        if (url.pathname === '/__ui-fixture/review-target' && req.method === 'GET')
          return json({
            scope: crossScope,
            kind: 'portfolio',
            runId: frozen.id,
            expectedFingerprint: frozen.document.fingerprint,
            returnPath: '/enterprise/synthetic-server/screens/reviews',
            returnPeriod: frozen.document.result.inputManifest.period,
          })
        if (url.pathname === '/__fixture/witness' && req.method === 'GET') {
          const runtime = readUiNextHttpRuntime()
          return json({
            runId,
            pid: process.pid,
            bootstrap,
            before,
            after: await counts(),
            requests,
            containerReads: runtime.containerReads,
            databaseReads: runtime.databaseReads,
            sameDatabase: true,
            databaseCloseCount,
            auth: 'synthetic actor and Clerk hook; external Clerk not tested',
          })
        }
        if (url.pathname === '/__fixture/stop' && req.method === 'POST') {
          if (req.headers['x-enterprise-test-run-id'] !== runId)
            return json({ code: 'RUN_OWNER_REJECTED' }, 403)
          json({ stopped: true, runId, pid: process.pid })
          void stop().catch((error: unknown) => {
            console.error(error)
            process.exitCode = 1
          })
          return
        }
        res.setHeader('X-UI-Test-Transport', 'actual-next-http-webpack-synthetic-auth')
        const started = Date.now()
        await handle(req, res)
        if (!url.pathname.startsWith('/_next/')) {
          const entry = {
            path: url.pathname + url.search,
            method: req.method ?? 'GET',
            status: res.statusCode,
            durationMs: Date.now() - started,
          }
          requests.push(entry)
          await appendFile(
            resolve(out, 'request-journal.jsonl'),
            JSON.stringify({ runId, ...entry }) + '\n',
          )
        }
      } catch (error) {
        console.error(error instanceof Error ? error.stack : 'fixture error')
        if (!res.headersSent) json({ code: 'FIXTURE_ERROR' }, 500)
        else res.end()
      }
    })
    async function stop() {
      if (closing) return
      closing = true
      const httpClosed = new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      )
      server.closeIdleConnections()
      await app.close()
      await httpClosed
      const runtime = readUiNextHttpRuntime(),
        after = await counts()
      await journey.close()
      await closeDatabase()
      const verified =
        runtime.containerReads > 0 && runtime.databaseReads > 0 && databaseCloseCount === 1
      await writeFile(
        resolve(out, 'server-final.json'),
        JSON.stringify(
          {
            runId,
            pid: process.pid,
            bootstrap,
            requests,
            before,
            after,
            containerReads: runtime.containerReads,
            databaseReads: runtime.databaseReads,
            sameDatabase: true,
            databaseCloseCount,
            verified,
            syntheticAuth: true,
            customerIntegration: false,
            reviewRequests,
          },
          null,
          2,
        ),
        { flag: 'wx' },
      )
      assert(verified, '실제 Next 구성·DB 조회와 정확한 1회 DB 종료 증거가 필요합니다.')
      process.exit(0)
    }
    await new Promise<void>((done, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', done)
    })
    await writeFile(
      resolve(out, 'server-proof.json'),
      JSON.stringify(
        {
          runId,
          pid: process.pid,
          origin,
          bootstrap,
          before,
          sBootstrap,
          reviewRequests,
          syntheticAuth: true,
          customerIntegration: false,
          sameDatabase: true,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    )
    console.log(`READY ${origin} PID ${process.pid} RUN ${runId}`)
    process.on(
      'SIGINT',
      () =>
        void stop().catch((error: unknown) => {
          console.error(error)
          process.exitCode = 1
        }),
    )
    process.on(
      'SIGTERM',
      () =>
        void stop().catch((error: unknown) => {
          console.error(error)
          process.exitCode = 1
        }),
    )
  } catch (error) {
    await closeDatabase()
    throw error
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
