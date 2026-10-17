import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedPresentationPortfolioCases } from '@/infrastructure/enterprise/presentation-portfolio-seed'
import { seedPresentationResourceCases } from '@/infrastructure/enterprise/presentation-resource-seed'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createEnterpriseInvestmentPlanRoutes } from '@/infrastructure/http/routes/enterprise-investment-plans-api'

describe('공유 기반을 포함한 투자 조합의 실제 저장', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  let resources: Awaited<ReturnType<typeof seedPresentationResourceCases>>
  let prepared: Awaited<ReturnType<typeof seedPresentationPortfolioCases>>
  beforeEach(async () => {
    f = await createPresentationFixture()
    resources = await seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input)
    prepared = await seedPresentationPortfolioCases(f.deps, f.evidenceDeps, {
      ...f.input,
      resources,
    })
  })
  afterEach(async () => {
    await f?.database.close()
  })

  it('같은 기반의 비용·공수는 한 번 포함하고 예산·역할·의존·배타 선택을 구분한다', async () => {
    expect(prepared).toHaveLength(6)
    const get = (key: string) => prepared.find((row) => row.catalogKey === key)!
    const normal = get('CS-F01').evaluation.document.result
    expect(normal.costs.cash).toMatchObject({
      status: 'calculated',
      value: { amount: '11000000' },
    })
    expect(normal.costScope).toBe('direct_only')
    expect(normal.humanMinutesByRole.operator).toBe('9000')
    expect(
      normal.constraints.filter((row) => row.id === get('CS-F01').cashConstraintId),
    ).toMatchObject([{ status: 'feasible' }])
    expect(normal.claimEligibility.realizedRoi).toBe(false)
    expect(normal.status).toBe('unknown')
    const overBudget = get('CS-F02').evaluation.document.result
    expect(
      overBudget.constraints.find((row) => row.id === get('CS-F02').cashConstraintId),
    ).toMatchObject({ status: 'violated' })
    const overLabor = get('CS-F03').evaluation.document.result
    expect(
      overLabor.constraints.find((row) => row.id === get('CS-F03').laborConstraintId),
    ).toMatchObject({ status: 'violated' })
    expect(get('CS-F04').evaluation.document.result.missingDependencyChoiceIds).toHaveLength(1)
    const longTerm = get('CS-F06').cashFlow!
    expect(longTerm.withoutRate).toMatchObject({ result: { npv: { status: 'unknown' } } })
    expect(longTerm.withRate).toMatchObject({
      result: {
        npv: { status: 'calculated', value: { amount: '413223.140495867769' } },
        cashTotal: { amount: '2000000' },
      },
    })
    const exclusive = get('CS-F05')
    const routes = createEnterpriseInvestmentRoutes(f.deps)
    const { revision } = exclusive.portfolio
    const fields = {
      name: revision.name,
      purpose: revision.purpose,
      period: revision.period,
      currency: revision.currency,
      baselineRevisionId: revision.baselineRevisionId,
      choices: revision.choices,
      selectedChoiceIds: revision.choices.map((row) => row.id),
      resourcePoolRevisionIds: revision.resourcePoolRevisionIds,
      constraints: revision.constraints,
    }
    expect(
      await callRoute(
        routes.portfolioRevise,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/portfolios/${revision.entityId}/revisions`,
          'POST',
          investmentToJson({
            dataMode: 'demo',
            expectedRevisionId: revision.id,
            expectedGeneration: revision.revisionNo,
            fields,
          }),
        ),
        { organizationId: f.input.organizationId, portfolioId: revision.entityId },
      ),
    ).toMatchObject({ status: 422 })
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from enterprise_portfolios) portfolios,' +
            '(select count(*)::int from enterprise_portfolio_evaluations) evaluations,' +
            '(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ portfolios: 6, evaluations: 6 })
    expect(
      await seedPresentationPortfolioCases(f.deps, f.evidenceDeps, { ...f.input, resources }),
    ).toEqual(prepared)
    expect(await count()).toEqual(before)
    const fixed = longTerm.evidence
    const evidenceRoutes = createEnterpriseEvidenceRoutes(f.evidenceDeps)
    expect(
      await callRoute(
        evidenceRoutes.evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${fixed.source.id}/rights`, 'POST', {
          context: fixed.evidence.context,
          expected: { revisionId: fixed.rights.id, generation: 1 },
          review: {
            evidenceLocation: fixed.rights.evidenceLocation,
            permissions: { ...fixed.rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: null,
            restrictions: [],
          },
        }),
        { sourceRevisionId: fixed.source.id },
      ),
    ).toMatchObject({ status: 201 })
    const planRoutes = createEnterpriseInvestmentPlanRoutes(f.deps)
    const capital = longTerm.capitals[0]!
    expect(
      await callRoute(
        planRoutes.capitalRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/capital-plans/${capital.identity.id}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, capitalPlanId: capital.identity.id },
      ),
    ).toMatchObject({ status: 200 })
    const comparisons = createEnterpriseInvestmentComparisonRoutes(f.deps)
    expect(
      await callRoute(
        comparisons.investmentCashFlowPreview,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/investment-cash-flow-previews`,
          'POST',
          {
            dataMode: 'demo',
            currency: 'KRW',
            period: capital.revision.period,
            baselineRevision: {
              entityId: get('CS-F06').portfolio.identity.id,
              revisionId: get('CS-F06').portfolio.revision.id,
            },
            cashBasis: 'nominal',
            rateBasis: 'nominal',
            operatingCostsIncluded: true,
            policy: {
              kind: 'periodic_discrete',
              version: 1,
              rate: '0.1',
              allowNegativeRate: false,
            },
            sources: longTerm.capitals.map((row, index) => ({
              kind: 'capital',
              revision: { entityId: row.identity.id, revisionId: row.revision.id },
              scenario: index === 0 ? 'baseline' : 'change',
              periodIndices:
                index === 0
                  ? { 'lease-year-1': 1, 'lease-year-2': 2 }
                  : { [`${row.revision.id}:purchase`]: 0 },
            })),
          },
        ),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
  })
})
