import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationReviewCases } from '@/infrastructure/enterprise/presentation-review-seed'
import { seedPresentationMonthlyObservations } from '@/infrastructure/enterprise/presentation-monthly-seed'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseInvestmentStateRoutes } from '@/infrastructure/http/routes/enterprise-investment-state-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPresentationSeedCommands } from '@/infrastructure/enterprise/presentation-seed-commands'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'

describe('검토·선택·승인·실행·접근 제한의 구분', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('초안부터 별도 적법 근거의 복구까지 실제 명령으로 준비하고 개별 사건을 보존한다', async () => {
    f = await createPresentationFixture()
    const now = () => new Date('2026-10-16T00:00:00.000Z')
    const deps = { ...f.deps, requestNow: now }
    const observationDeps = { ...f.observationDeps, requestNow: now }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const tcaDeps = { ...f.tcaDeps, requestNow: now }
    const projectDeps = { ...f.platformDeps, requestNow: now }
    const monthly = await seedPresentationMonthlyObservations(
      deps,
      observationDeps,
      evidenceDeps,
      tcaDeps,
      { ...f.input, selections: [{ serviceKey: 'U07', month: '2026-09' }] },
    )
    const input = { ...f.input, monthly }
    const result = await seedPresentationReviewCases(
      deps,
      observationDeps,
      evidenceDeps,
      tcaDeps,
      projectDeps,
      input,
    )
    expect(result).toHaveLength(6)
    const get = (key: string) => result.find((row) => row.catalogKey === key)!
    expect(get('CS-J01')).toMatchObject({ evaluationRunId: null, selection: null })
    expect(get('CS-J02').reviews.map((row) => row.state)).toEqual(['reviewed'])
    expect(get('CS-J02').selection).toMatchObject({ selectionType: 'select' })
    expect(get('CS-J02').investment).toBeUndefined()
    expect(get('CS-J03').investment).toMatchObject({
      evaluation: { document: { result: { status: 'feasible', costScope: 'full_tca' } } },
      authorization: { budgetBasis: 'cash' },
      budgetReservation: { status: 'reserved' },
      budgetLink: { status: 'linked' },
    })
    expect(get('CS-J04').execution).toMatchObject({
      fields: { state: 'planned', plannedStart: '2026-10-31T15:00:00.000Z' },
      observations: [],
    })
    expect(get('CS-J05').reviews).toHaveLength(2)
    expect(get('CS-J05').reviews[1]).toMatchObject({
      state: 'submitted',
      supersedesRequestId: null,
    })
    expect(get('CS-J05').reviews[0]).toMatchObject({ state: 'reviewed' })
    const restored = get('CS-J06')
    expect(restored.restricted).toBeDefined()
    const api = createEnterpriseDecisionRoutes(deps)
    const investment = get('CS-J03').investment!
    expect(
      await callRoute(
        createEnterpriseInvestmentStateRoutes(deps).portfolioBudgetLinksRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/portfolios/${investment.portfolio.identity.id}/budget-links?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, portfolioId: investment.portfolio.identity.id },
      ),
    ).toMatchObject({
      status: 200,
      body: {
        links: expect.arrayContaining([
          expect.objectContaining({
            status: 'linked',
            baselineMappingRevisionId: investment.mapping.id,
          }),
        ]),
      },
    })
    expect(
      await callRoute(
        api.casesCreate,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/decision-cases`,
          'POST',
          {
            dataMode: 'demo',
            name: '현금 경계의 기준 혼용 점검',
            purpose: '현금 경계를 기간 원가 안건에 잘못 연결하지 않습니다.',
            decisionType: 'investment',
            ownerRole: '도입 검토 담당',
            targets: investment.decision.revision.targets.map((target) => {
              const { organizationId: _organizationId, dataMode: _dataMode, ...ref } = target
              void _organizationId
              void _dataMode
              return ref
            }),
            period: investment.decision.revision.period,
            currency: investment.decision.revision.currency,
            costBasis: 'period_cost',
            outcomeDefinitionRevisionId: null,
            requirementRevisionId: null,
            costBoundaryRevisionId: investment.ledgers[1]!.ledger.boundary.id,
            deadline: null,
            reviewPolicyRevisionId: null,
            constraints: [],
            baselineKey: null,
            candidates: [],
          },
        ),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    const read = (caseId: string) =>
      callRoute(
        api.caseRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${caseId}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, caseId },
      )
    expect(await read(restored.restricted!.caseId)).toMatchObject({ status: 403 })
    expect(await read(restored.caseId)).toMatchObject({ status: 200 })
    const count = async () =>
      (await f.database.client.query('select count(*)::int count from audit_events')).rows[0]
    const before = await count()
    expect(
      await seedPresentationReviewCases(deps, observationDeps, evidenceDeps, tcaDeps, projectDeps, {
        ...input,
        previous: result,
      }),
    ).toEqual(result)
    expect(await count()).toEqual(before)
    const commands = createPresentationSeedCommands(deps.hasher, input)
    const source = investment.mappingSource
    await commands.send(
      createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
      `/api/enterprise/evidence/sources/${source.source.id}/rights`,
      { sourceRevisionId: source.source.id },
      {
        context: source.source.context,
        expected: { revisionId: source.rights.id, generation: 1 },
        review: {
          evidenceLocation: source.rights.evidenceLocation,
          permissions: { ...source.rights.permissions, process: 'denied' },
          validFrom: null,
          validUntil: null,
          attribution: null,
          restrictions: ['기간 매핑의 새 처리 이용을 중지했습니다.'],
        },
      },
      'review-budget-process-denied',
      'CS-J03',
    )
    const budgetPath = `/api/organizations/${f.input.organizationId}/enterprise/portfolios/${investment.portfolio.identity.id}/budget-links`
    const budgetBody = {
      dataMode: 'demo',
      command: 'link',
      expectedAuthorizationId: investment.authorization.id,
      allocationId: investment.budgetReservation.allocationId,
      expectedCurrentLinkId: investment.budgetReservation.id,
      baselineId: investment.projectBudget.baseline.id,
      projectId: investment.projectBudget.project.id,
      periodMappingRevisionId: investment.mapping.id,
    }
    const stopped = await count()
    const resend = (key: string, currentLinkId = investment.budgetReservation.id) =>
      callRoute(
        createEnterpriseInvestmentRoutes(deps).portfolioBudget,
        f.request(budgetPath, 'POST', { ...budgetBody, expectedCurrentLinkId: currentLinkId }, key),
        { organizationId: f.input.organizationId, portfolioId: investment.portfolio.identity.id },
      )
    expect(await resend(await commands.stable('review-budget-link', 'CS-J03'))).toMatchObject({
      status: 403,
    })
    expect(
      await resend(
        await commands.stable('review-budget-link-after-revoke', 'CS-J03'),
        investment.budgetLink.id,
      ),
    ).toMatchObject({ status: 403 })
    expect(await count()).toEqual(stopped)
    await f.role('viewer')
    await expect(
      seedPresentationReviewCases(deps, observationDeps, evidenceDeps, tcaDeps, projectDeps, {
        ...input,
        previous: result,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await count()).toEqual(stopped)
  }, 180000)
})
