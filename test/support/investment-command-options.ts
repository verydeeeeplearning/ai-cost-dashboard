import { prepareSyntheticBaselineMappingProof } from './enterprise-baseline-mapping-proof'
import assert from 'node:assert/strict'
import { createProviderToAuthorizationFixture } from './provider-to-authorization'
import { callRoute } from './http'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { createInvestmentCommandOptionsRoute } from '@/infrastructure/http/routes/enterprise-investment-command-options-api'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'

/** 합성 승인 예산과 명시적인 기간 mapping을 미리 준비하며 사용자가 ID·금액을 다시 입력하지 않습니다. */
export async function createInvestmentCommandOptionsFixture() {
  let queries = 0,
    reads = 0
  const signatures = new Map<string, number>()
  const fixture = await createProviderToAuthorizationFixture((query) => {
    queries++
    const signature = query.replace(/\s+/g, ' ').trim()
    signatures.set(signature, (signatures.get(signature) ?? 0) + 1)
    if (/^\s*(select|with)\b/i.test(query)) reads++
  })
  const { f, routes } = fixture
  const timings: {
    name: string
    durationMs: number
    queries: number
    reads: number
    topQueries: { sql: string; count: number }[]
  }[] = []
  const timed = async <T>(name: string, work: () => Promise<T>) => {
    const start = performance.now(),
      beforeQueries = queries,
      beforeReads = reads,
      beforeSignatures = new Map(signatures)
    try {
      return await work()
    } finally {
      timings.push({
        name,
        durationMs: Math.round(performance.now() - start),
        queries: queries - beforeQueries,
        reads: reads - beforeReads,
        topQueries: [...signatures]
          .map(([sql, count]) => ({ sql, count: count - (beforeSignatures.get(sql) ?? 0) }))
          .filter((entry) => entry.count > 0)
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
      })
    }
  }

  try {
    const project = await f.project(),
      scenario = await f.scenario(project.id)
    const response = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: scenario.run.id,
        reason: '합성 프로젝트 예산 준비',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    assert.equal(response.status, 201, JSON.stringify(response.body))
    const baseline = (
      response.body as {
        baseline: { id: string; snapshot: { periods: { periodId: string; amount: string }[] } }
      }
    ).baseline
    const snapshot = (
      await f.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const proof = await prepareSyntheticBaselineMappingProof(f)
    const mapping = await callRoute(
      routes.baselineMappingCreate,
      f.request(
        `/api/organizations/${f.scope.organizationId}/enterprise/baseline-mappings`,
        'POST',
        {
          dataMode: 'demo',
          fields: {
            baselineId: baseline.id,
            projectId: project.id,
            sourceSnapshotHash: investmentDigest(snapshot),
            selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
            period: f.period,
            budgetBasis: 'period_cost',
            interpretation:
              '합성 시연에서 고정 검토기간에 대응하는 명시적 가정입니다. 기존 예산·실제 계약·지급을 승인하지 않습니다.',
            evidence: [proof],
          },
        },
      ),
      { organizationId: f.scope.organizationId },
    )
    assert.equal(mapping.status, 201, JSON.stringify(mapping.body))
    const optionsRoute = createInvestmentCommandOptionsRoute({
      ...f.dependencies,
      requestNow: () => new Date(f.time),
    })
    const readOptions = () =>
      timed('command-options GET', () =>
        callRoute(
          optionsRoute,
          f.request(
            `/api/organizations/${f.scope.organizationId}/enterprise/views/portfolios/${fixture.view.identity.id}/command-options?${new URLSearchParams({ dataMode: 'demo', evaluationId: fixture.fixed.evaluationRunId, fingerprint: fixture.fixed.fingerprint })}`,
          ),
          fixture.params,
        ),
      )

    return {
      ...fixture,
      project,
      baseline,
      mappingRevisionId: (mapping.body as { revision: { id: string } }).revision.id,
      optionsRoute,
      readOptions,
      timings,
      post: (
        handler: Parameters<typeof fixture.post>[0],
        path: string,
        body: object,
        key?: string,
      ) => timed(path, () => fixture.post(handler, path, body, key)),
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
