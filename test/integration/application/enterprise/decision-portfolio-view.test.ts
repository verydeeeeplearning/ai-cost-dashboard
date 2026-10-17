import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { ReadDecisionPortfolio } from '@/application/enterprise/use-cases/read-decision-portfolio'
import { USER_ID } from '../../../support/platform-db'
import { createDecisionPortfolioRoute } from '@/infrastructure/http/routes/enterprise-decision-portfolio-api'
import { callRoute } from '../../../support/http'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  createReviewMutationFixture,
  mutationRows,
} from '../../../support/enterprise-evidence-mutation-full-oracle'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { supplyChainCaseRevisionFields } from '../../../support/supply-chain-persistence-fixture'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'

describe('고정 투자 조합 조회', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  const id = randomUUID()
  beforeAll(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    const investments = new EnterpriseInvestments(f.dependencies)
    const pool = await investments.reviseResource(f.context, {
      scope: f.scope,
      fields: {
        name: '합성 공유 GPU',
        lifecycle: 'available',
        kind: 'gpu',
        period: f.period,
        unit: 'gpu_hour',
        populationId: 'fixture-gpu',
        capacity: { value: '80', unit: 'gpu_hour', populationId: 'fixture-gpu', period: f.period },
        currency: 'KRW',
        costLines: [],
      },
    })
    const source = await investments.registerUsage(f.context, {
      scope: f.scope,
      source: {
        poolRevisionId: pool.revision.id,
        serviceRevisionId: f.service.revision.id,
        serviceId: f.service.service.id,
        kind: 'demand',
        quantity: { value: '100', unit: 'gpu_hour', populationId: 'fixture-gpu', period: f.period },
        measurementDatasetRevisionId: null,
        datumBasis: 'assumed',
        completeness: 'complete',
        syntheticDependency: true,
        evidence: [
          {
            scope: 'public',
            dataType: 'synthetic_fixture',
            revisionId: 'dwi36-resource-assumption',
            applicabilityRevisionId: 'dwi36-resource-assumption-scope',
          },
        ],
      },
    })
    const usage = await investments.reviseUsage(f.context, {
      scope: f.scope,
      sourceUsageId: source.id,
    })
    const value = {
      ...f.portfolio,
      resourcePoolRevisionIds: [pool.revision.id],
      choices: f.portfolio.choices.map((choice) => ({
        ...choice,
        resourceUsageRevisionIds: [usage.id],
      })),
      constraints: [
        { id: randomUUID(), kind: 'capacity' as const, poolRevisionId: pool.revision.id },
      ],
    }
    const portfolio = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    const originals = await f.dependencies.unitOfWork.readSnapshot(async (tx) => ({
      alternatives: await tx.cases.listAlternativeRevisions(f.scope, f.choice.caseRevisionId),
      decision: (await tx.evaluations.getById(f.scope, f.choice.evaluationRunId))!,
    }))
    const document = await evaluatePortfolioReview(
      {
        portfolio,
        alternatives: originals.alternatives,
        resources: [pool.revision],
        usages: [usage],
        decisionDocuments: [
          { evaluationRunId: originals.decision.id, document: originals.decision.document },
        ],
      },
      f.dependencies.hasher,
    )
    f = { ...f, portfolio, document }
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      await tx.portfolios.insert(f.identity)
      await tx.portfolios.saveRevision(f.scope, {
        revision: f.portfolio,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.portfolios.insertEvaluation({
        ...f.scope,
        id,
        portfolioRevisionId: f.portfolio.id,
        createdAt: f.time,
        createdBy: USER_ID,
        document: f.document,
      })
    })
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('평가를 임의로 선택하지 않고 저장 목록과 현재 선택을 별도로 제공합니다', async () => {
    const view = await new ReadDecisionPortfolio(f.dependencies).execute(f.context, {
      scope: f.scope,
      portfolioId: f.identity.id,
    })
    expect(view.evaluation).toBeNull()
    expect(view.evaluations.items.map((row) => row.id)).toContain(id)
    expect(view.current.decision).toBeNull()
    expect(view.claimEligibility).toEqual({
      optimal: false,
      realizedRoi: false,
      technicalSloValidated: false,
    })
  })
  it('지정한 원문 비용과 미확인 역할·용량을 보존하며 GET으로 쓰지 않습니다', async () => {
    const before = await f.database.client.query('select count(*)::int n from audit_events')
    const view = await new ReadDecisionPortfolio(f.dependencies).execute(f.context, {
      scope: f.scope,
      portfolioId: f.identity.id,
      evaluationId: id,
      fingerprint: f.document.fingerprint,
    })
    expect(view.evaluation?.document).toEqual(f.document)
    expect(view.evaluation?.g08.costs).toEqual(f.document.result.costs)
    expect(view.evaluation?.g09.resources).toHaveLength(1)
    expect(view.evaluation?.g09.resources[0]?.summary).toMatchObject({
      demand: '100',
      reservation: null,
      actual: null,
      capacity: '80',
      capacityStatus: 'violated',
      technicalSloValidated: false,
    })
    expect(view.evaluation?.g09.usageSources[0]).toMatchObject({
      datumBasis: 'assumed',
      syntheticDependency: true,
    })
    expect(view.current.authorization).toBeNull()
    expect(
      (await f.database.client.query('select count(*)::int n from audit_events')).rows,
    ).toEqual(before.rows)
  })
  it('명시 비교만 제공하고 다른 mode와 잘못된 fingerprint를 거부합니다', async () => {
    const service = new ReadDecisionPortfolio(f.dependencies)
    const input = {
      scope: f.scope,
      portfolioId: f.identity.id,
      evaluationId: id,
      fingerprint: f.document.fingerprint,
    }
    const view = await service.execute(f.context, {
      ...input,
      comparisonEvaluationId: id,
      comparisonFingerprint: f.document.fingerprint,
    })
    expect(view.comparison?.status).toBe('limited')
    expect(view.comparison?.reasonCode).toBe('COMPARISON_COST_SCOPE_UNCONFIRMED')
    await expect(
      service.execute(f.context, { ...input, fingerprint: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    await expect(
      service.execute(f.context, { ...input, scope: { ...f.scope, dataMode: 'customer' } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      service.execute(f.context, {
        scope: f.scope,
        portfolioId: f.identity.id,
        comparisonEvaluationId: id,
        comparisonFingerprint: f.document.fingerprint,
      }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
  })
  it('GET factory가 명시 평가를 반환하고 중복 query를 거부합니다', async () => {
    const route = createDecisionPortfolioRoute(f.dependencies)
    const path = `/api/organizations/${f.scope.organizationId}/enterprise/views/portfolios/${f.identity.id}`
    const params = { organizationId: f.scope.organizationId, portfolioId: f.identity.id }
    const response = await callRoute(
      route,
      f.request(`${path}?dataMode=demo&evaluationId=${id}&fingerprint=${f.document.fingerprint}`),
      params,
    )
    expect(response.status).toBe(200)
    expect((response.body as { evaluation: { id: string } }).evaluation.id).toBe(id)
    expect(
      (await callRoute(route, f.request(`${path}?dataMode=demo&dataMode=customer`), params)).status,
    ).toBe(400)
  })
  it('첫 snapshot 뒤 실제 membership을 회수하면 응답 전체를 거부합니다', async () => {
    const actor = f.context.actor
    if (actor.kind !== 'user') throw new Error('시험에는 인증된 사용자가 필요합니다.')
    const saved = (
      await f.database.client.query<{ roles: string[] }>(
        'select roles from memberships where organization_id=$1 and user_id=$2',
        [f.scope.organizationId, actor.userId],
      )
    ).rows[0]!
    let reads = 0
    const uow = f.dependencies.unitOfWork
    const service = new ReadDecisionPortfolio({
      ...f.dependencies,
      unitOfWork: {
        run: uow.run.bind(uow),
        writeSnapshot: uow.writeSnapshot.bind(uow),
        readSnapshot: async (work) => {
          const result = await uow.readSnapshot(work)
          if (++reads === 1)
            await f.database.client.query(
              "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
              [f.scope.organizationId, actor.userId],
            )
          return result
        },
      },
    })
    try {
      await expect(
        service.execute(f.context, {
          scope: f.scope,
          portfolioId: f.identity.id,
          evaluationId: id,
          fingerprint: f.document.fingerprint,
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(reads).toBe(1)
    } finally {
      await f.database.client.query(
        "update memberships set status='active',removed_at=null,roles=$1 where organization_id=$2 and user_id=$3",
        [saved.roles, f.scope.organizationId, actor.userId],
      )
    }
  })
})

describe('고정 조합·후보 이름의 표시 투영', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  const evaluationId = randomUUID()
  beforeAll(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      await tx.portfolios.insert(f.identity)
      expect(
        await tx.portfolios.saveRevision(f.scope, {
          revision: f.portfolio,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await tx.portfolios.insertEvaluation({
        ...f.scope,
        id: evaluationId,
        portfolioRevisionId: f.portfolio.id,
        createdAt: f.time,
        createdBy: USER_ID,
        document: f.document,
      })
    })
  })
  afterAll(async () => f?.database.close())

  it('목록·명시 선택·비교에 고정 이름을 투영하고 document/hash를 그대로 보존합니다', async () => {
    const before = await mutationRows(f.database, [
      'enterprise_portfolio_evaluations',
      'audit_events',
    ])
    const view = await new ReadDecisionPortfolio(f.dependencies).execute(f.context, {
      scope: f.scope,
      portfolioId: f.identity.id,
      evaluationId,
      fingerprint: f.document.fingerprint,
      comparisonEvaluationId: evaluationId,
      comparisonFingerprint: f.document.fingerprint,
    })
    const display = {
      portfolioName: f.portfolio.name,
      portfolioRevisionNo: f.portfolio.revisionNo,
      period: f.portfolio.period,
      currency: f.portfolio.currency,
      selectedChoiceCount: f.portfolio.selectedChoiceIds.length,
    }
    expect(view.evaluations.items[0]).toMatchObject({ display })
    expect(view.evaluation).toMatchObject({
      display,
      document: f.document,
      choices: [{ display: { caseName: '투자 안건', alternativeName: 'api' } }],
    })
    expect(view.comparison?.evaluation).toMatchObject({ display })
    expect(
      (await mutationRows(f.database, ['enterprise_portfolio_evaluations', 'audit_events'])).hash,
    ).toBe(before.hash)
  })

  it('S read가 저장 네 참조를 유지하며 과거 개정의 case identity와 이름을 제공합니다', async () => {
    const source = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.cases.getRevision(f.scope, f.choice.caseRevisionId),
    )
    expect(source).not.toBeNull()
    const view = await new EnterpriseInvestments(f.dependencies).read(
      f.context,
      { scope: f.scope, entityId: f.identity.id },
      'portfolio',
    )
    expect(view).toMatchObject({
      choiceDisplays: [
        {
          choiceId: f.choice.id,
          caseId: source!.entityId,
          caseRevisionId: f.choice.caseRevisionId,
          alternativeRevisionId: f.choice.alternativeRevisionId,
          evaluationRunId: f.choice.evaluationRunId,
          evaluationFingerprint: f.choice.evaluationFingerprint,
          frozenCaseName: source!.name,
          frozenAlternativeName: 'api',
        },
      ],
    })
    expect(view.revision).toEqual(f.portfolio)
  })

  it('current head의 이름을 바꿔도 페이지 밖의 과거 선택·비교와 지문을 유지합니다', async () => {
    const value = {
      ...f.portfolio,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: f.portfolio.id,
      name: '현재 조합의 새 이름',
      payloadHash: '0'.repeat(64),
    }
    const renamed = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      expect(
        await tx.portfolios.saveRevision(f.scope, {
          revision: renamed,
          expectedRevisionId: f.portfolio.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
      await tx.portfolios.insertEvaluation({
        ...f.scope,
        id: randomUUID(),
        portfolioRevisionId: renamed.id,
        createdAt: '2026-10-08T00:00:00Z',
        createdBy: USER_ID,
        document: await evaluatePortfolioReview(
          {
            portfolio: renamed,
            alternatives: await tx.cases.listAlternativeRevisions(f.scope, f.choice.caseRevisionId),
            resources: [],
            usages: [],
            decisionDocuments: [
              {
                evaluationRunId: f.choice.evaluationRunId,
                document: (await tx.evaluations.getById(f.scope, f.choice.evaluationRunId))!
                  .document,
              },
            ],
          },
          f.dependencies.hasher,
        ),
      })
    })
    const owner = (await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.cases.getRevision(f.scope, f.choice.caseRevisionId),
    ))!
    const decisions = new EnterpriseDecisions(f.dependencies)
    const currentCase = await decisions.read(f.context, { scope: f.scope, caseId: owner.entityId })
    const fields = supplyChainCaseRevisionFields(currentCase)
    await decisions.revise(f.context, {
      scope: f.scope,
      caseId: owner.entityId,
      expectedRevisionId: currentCase.revision.id,
      expectedGeneration: currentCase.decisionCase.generation,
      logicalCommandId: randomUUID(),
      fields: {
        ...fields,
        name: '현재 안건의 새 이름',
        candidates: fields.candidates.map((v) => ({ ...v, name: '현재 대안의 새 이름' })),
      },
    })
    const before = await mutationRows(f.database, [
      'enterprise_portfolio_evaluations',
      'audit_events',
    ])
    const service = new ReadDecisionPortfolio(f.dependencies)
    const input = {
      scope: f.scope,
      portfolioId: f.identity.id,
      evaluationId,
      fingerprint: f.document.fingerprint,
      comparisonEvaluationId: evaluationId,
      comparisonFingerprint: f.document.fingerprint,
      limit: 1,
    }
    const view = await service.execute(f.context, input)
    expect(view.evaluations.items[0]?.id).not.toBe(evaluationId)
    expect(view.evaluations.items[0]).toMatchObject({
      display: { portfolioName: renamed.name, portfolioRevisionNo: 2 },
    })
    expect(view.evaluation).toMatchObject({
      display: { portfolioName: f.portfolio.name, portfolioRevisionNo: 1 },
      document: f.document,
      choices: [
        { display: { caseId: owner.entityId, caseName: '투자 안건', alternativeName: 'api' } },
      ],
    })
    expect(view.comparison?.evaluation).toMatchObject({
      display: { portfolioName: f.portfolio.name },
      document: f.document,
    })
    await expect(
      service.execute(f.context, { ...input, fingerprint: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    expect(
      (await mutationRows(f.database, ['enterprise_portfolio_evaluations', 'audit_events'])).hash,
    ).toBe(before.hash)
    const originalRead = await new EnterpriseInvestments(f.dependencies).read(
      f.context,
      { scope: f.scope, entityId: f.identity.id },
      'portfolio',
    )
    expect(originalRead).toMatchObject({
      choiceDisplays: [{ frozenCaseName: '투자 안건', frozenAlternativeName: 'api' }],
    })
  })
})

describe('새 고정 이름의 현재 권리', () => {
  it.each(['X01', 'S'] as const)(
    '%s 이름을 반환하기 전에 비선택 대안의 근거 권리를 다시 검사합니다',
    async (screen) => {
      const f = await createReviewMutationFixture()
      try {
        const original = f.writeUnitOfWork
        let reads = 0
        const guarded: EnterpriseUnitOfWork = {
          run: (work) => original.run(work),
          writeSnapshot: (work) => original.writeSnapshot(work),
          readSnapshot: async (work) => {
            if (++reads === 2) await f.revokeRights()
            return original.readSnapshot(work)
          },
        }
        const deps = {
          ...f.deps,
          capabilities: enterpriseCapabilities({
            decisions: true,
            decision_evaluations: true,
            portfolios: true,
          }),
          unitOfWork: guarded,
        }
        const before = await mutationRows(f.database, [
          'enterprise_portfolio_evaluations',
          'enterprise_decision_evaluations',
        ])
        const result =
          screen === 'X01'
            ? new ReadDecisionPortfolio(deps).execute(f.context, {
                scope: f.scope,
                portfolioId: f.portfolio.identity.id,
                evaluationId: f.frozen.id,
                fingerprint: f.frozen.document.fingerprint,
              })
            : new EnterpriseInvestments(deps).read(
                f.context,
                { scope: f.scope, entityId: f.portfolio.identity.id },
                'portfolio',
              )
        await expect(result).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
        expect(reads).toBe(2)
        expect(
          (
            await mutationRows(f.database, [
              'enterprise_portfolio_evaluations',
              'enterprise_decision_evaluations',
            ])
          ).hash,
        ).toBe(before.hash)
      } finally {
        await f.database.close()
      }
    },
    60000,
  )
})
