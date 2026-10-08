import { randomUUID } from 'node:crypto'
import { expect } from 'vitest'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { callRoute } from '../http'
import { ORG_ID } from '../platform-db'
import { createAcceptanceAuthorizationFixture } from './authorization-fixture'
import { digest } from './numeric-oracles'

/** 실제 HTTP 승인·기준선·기간 매핑·서로 다른 두 배정을 만드는 합성 시험이다. */
export async function createPaymentFollowupFixture() {
  const ready = await createAcceptanceAuthorizationFixture()
  const { f, routes, post, fixed } = ready
  try {
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '합성 지급 중복 검토 선택',
      expectedCurrentDecisionId: null,
    })
    expect(selected.status).toBe(201)
    const approved = await post(routes.portfolioAuthorize, 'authorizations', {
      ...fixed,
      decisionRecordId: (selected.body as { id: string }).id,
      expectedCurrentAuthorizationId: null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: 'period_cost',
      reason: '합성 두 배정의 동일 지급 원천 검증',
      conditions: [],
    })
    expect(approved.status).toBe(201)
    const authorizationId = (approved.body as { id: string }).id
    const allocations: {
      allocationId: string
      baselineId: string
      amount: string
      linkId: string
    }[] = []
    for (let index = 0; index < 2; index++) {
      const project = await f.project(),
        scenario = await f.scenario(project.id)
      const baselineResponse = await callRoute(
        createBudgetApiRoutes(f.deps).F2,
        f.request('/api/projects/' + project.id + '/budget-baselines', 'POST', {
          runId: scenario.run.id,
          reason: '합성 지급 배정용 고정 기준선',
          expectedCurrentBaselineId: null,
        }),
        { projectId: project.id },
      )
      expect(baselineResponse.status).toBe(201)
      const baseline = (
        baselineResponse.body as {
          baseline: { id: string; snapshot: { periods: { periodId: string; amount: string }[] } }
        }
      ).baseline
      const raw = (
        await f.database.client.query<{ snapshot: unknown }>(
          'select snapshot from budget_baselines where id=$1',
          [baseline.id],
        )
      ).rows[0]!.snapshot
      const mapping = await callRoute(
        routes.baselineMappingCreate,
        f.request('/api/organizations/' + ORG_ID + '/enterprise/baseline-mappings', 'POST', {
          dataMode: 'demo',
          fields: {
            baselineId: baseline.id,
            projectId: project.id,
            sourceSnapshotHash: digest(raw),
            selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
            period: f.period,
            budgetBasis: 'period_cost',
            interpretation: '합성 연간 검토 매핑이며 원본 승인 변경 없음',
            evidence: [
              {
                scope: 'public',
                dataType: 'user_assumption',
                revisionId: 'synthetic-payment-period-v1',
                applicabilityRevisionId: 'demo-only-v1',
              },
            ],
          },
        }),
        { organizationId: ORG_ID },
      )
      expect(mapping.status).toBe(201)
      const allocationId = randomUUID(),
        amount = baseline.snapshot.periods[0]!.amount
      const reserved = await post(routes.portfolioBudget, 'budget-links', {
        command: 'reserve',
        expectedAuthorizationId: authorizationId,
        allocationId,
        expectedCurrentLinkId: null,
        amount: { amount, currency: 'USD' },
      })
      expect(reserved.status).toBe(201)
      const linked = await post(routes.portfolioBudget, 'budget-links', {
        command: 'link',
        expectedAuthorizationId: authorizationId,
        allocationId,
        expectedCurrentLinkId: (reserved.body as { link: { id: string } }).link.id,
        baselineId: baseline.id,
        projectId: project.id,
        periodMappingRevisionId: (mapping.body as { revision: { id: string } }).revision.id,
      })
      expect(linked.status).toBe(201)
      allocations.push({
        allocationId,
        baselineId: baseline.id,
        amount,
        linkId: (linked.body as { link: { id: string } }).link.id,
      })
    }
    const baselines = (
      await f.database.client.query(
        'select id,status,snapshot::text from budget_baselines order by id',
      )
    ).rows
    return { ...ready, authorizationId, allocations, baselines }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
