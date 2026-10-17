import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  HydrateDecisionCostGraphs,
  decisionCostTrendOrigin,
} from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { correctDecisionFact } from '../../../support/decision-facts'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import { randomUUID } from 'node:crypto'

describe('저장 SQL 평가에서 G01·G02 고정 원천 hydrate', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
  let reader: HydrateDecisionCostGraphs
  let context: Parameters<HydrateDecisionCostGraphs['execute']>[0]
  beforeEach(async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.f.database.db)
    context = {
      actor: await f.f.deps.currentActor.current(),
      requestId: 'graphs',
      now: new Date('2026-10-10T00:00:00Z'),
    }
    reader = new HydrateDecisionCostGraphs({
      unitOfWork,
      requestNow: () => context.now,
      hasher: f.f.deps.hasher,
      workflowReader: new EnterpriseDecisions({
        ...f.f.deps,
        unitOfWork,
        capabilities: enterpriseCapabilities({
          services: true,
          tca: true,
          decisions: true,
          decision_evaluations: true,
        }),
      }),
    })
  })
  afterEach(async () => {
    if (f) await f.close()
  })
  it('고정 workflow/TCA/snapshot/실제fact·매핑을 해석하고 미확인 분해를 꾸미지 않는다', async () => {
    const value = await reader.execute(context, f.bootstrap)
    expect(value.graphs.result.waterfall.opening).toBeNull()
    expect(value.graphs.result.waterfall.closing).toBeNull()
    expect(value.graphs.result.waterfall.closingKnownPartial).toBe('12320000')
    expect(value.graphInput.waterfall.groups).toEqual([])
    expect(value.reasons).toContain('API_DRIVER_STRUCTURE_UNAVAILABLE')
    expect(value.reasons).toContain('COMPARISON_EVALUATION_REQUIRED')
    expect(value.fixedSources[0]!.snapshot?.version).toBe(2)
    expect(value.fixedSources[0]!.facts.length).toBeGreaterThan(1)
    expect(value.fixedSources[0]!.mappings.length).toBe(1)
    const sourceDecisionFact = value.fixedSources[0]!.ledger.costLines[0]!.sourceDecisionFact!
    const native = { origin: 'organization_record' as const, sourceDecisionFact }
    const billingIds = new Set(
      value.fixedSources[0]!.facts.filter((row) => row.fact.kind === 'billing').map(
        (row) => row.id,
      ),
    )
    expect(decisionCostTrendOrigin([native], billingIds)).toBe('observed')
    expect(decisionCostTrendOrigin([native, { origin: 'public_rate_estimate' }], billingIds)).toBe(
      'unavailable',
    )
    expect(decisionCostTrendOrigin([{ origin: 'manual_assumption' }], billingIds)).toBe('forecast')
    expect(value.graphs.result.trend[0]).toMatchObject({
      kind: 'observed',
      representation: 'usage_estimate',
      knownPartial: '12320000',
      dataThrough: null,
    })
    expect(await reader.replay(context, value)).toEqual(value)
  })
  it('같은 기간의 고정 평가 비교는 관측을 두 번 더하지 않으며 partial 잔차는 null이다', async () => {
    const mutationContext = {
      ...context,
      annotate: () => {},
      request: new Request('https://example.test/'),
    }
    const value = await reader.execute(mutationContext, {
      ...f.bootstrap,
      comparisonEvaluationRunId: f.bootstrap.evaluationRunId,
    })
    expect(value.graphInput.periodPolicy).toBe('same_period')
    expect(value.graphs.result.trend).toHaveLength(1)
    expect(value.graphs.result.waterfall.residual).toBeNull()
  })
  it('현재 SQL 역할을 회수하면 저장된 private 파생 그래프도 재현을 거부한다', async () => {
    const value = await reader.execute(context, f.bootstrap)
    await f.f.database.client.query(
      "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(reader.replay(context, value)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('다른 조직·mode와 변조된 replay hash를 거부한다', async () => {
    await expect(
      reader.execute(context, {
        ...f.bootstrap,
        scope: { organizationId: SECOND_ORG_ID, dataMode: 'demo' },
      }),
    ).rejects.toThrow()
    await expect(
      reader.execute(context, {
        ...f.bootstrap,
        scope: { organizationId: ORG_ID, dataMode: 'customer' },
      }),
    ).rejects.toThrow()
    const value = await reader.execute(context, f.bootstrap)
    await expect(
      reader.replay(context, { ...value, inputManifestHash: '0'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      reader.replay(context, {
        ...value,
        policyVersion: 'unsupported' as typeof value.policyVersion,
      }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
  it('실제 workflow 목록은 같은 조직·mode·안건만 읽고 상한을 검사한다', async () => {
    const repository = new DrizzleEnterpriseEvaluationRepository(f.f.database.db)
    const rows = await repository.listWorkflowByCase(f.bootstrap.scope, f.bootstrap.caseId, 100)
    expect(rows.map((row) => row.id)).toEqual([f.bootstrap.evaluationRunId])
    expect(
      await repository.listWorkflowByCase(
        { ...f.bootstrap.scope, dataMode: 'customer' },
        f.bootstrap.caseId,
        100,
      ),
    ).toEqual([])
    expect(
      await repository.listWorkflowByCase(
        { organizationId: SECOND_ORG_ID, dataMode: 'demo' },
        f.bootstrap.caseId,
        100,
      ),
    ).toEqual([])
    expect(await repository.listWorkflowByCase(f.bootstrap.scope, ORG_ID, 100)).toEqual([])
    await expect(
      repository.listWorkflowByCase(f.bootstrap.scope, f.bootstrap.caseId, 101),
    ).rejects.toThrow()
    await expect(
      repository.listWorkflowByCase(f.bootstrap.scope, f.bootstrap.caseId, 0),
    ).rejects.toThrow()
  })
  it('새 원천 정정이 들어와도 과거 hydrate 원천·금액·hash를 바꾸지 않는다', async () => {
    const value = await reader.execute(context, f.bootstrap)
    const old = value.fixedSources[0]!.facts.find(
      (row) => row.fact.kind === 'billing' && row.fact.data.estimated,
    )!.fact
    if (old.kind !== 'billing') throw new Error('billing fixture')
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.f.database.db),
      sourceId = old.sourceId
    const checkpoint = await unitOfWork.readSnapshot((tx) =>
      tx.facts!.getCheckpoint(f.bootstrap.scope, sourceId),
    )
    const at = '2026-10-11T00:00:00.000Z'
    const collector = new IngestDecisionFacts({
      unitOfWork,
      ids: f.f.deps.ids,
      hasher: f.f.deps.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => at },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: [...DECISION_FACT_KINDS] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('격리 push fixture입니다.')
        },
      },
    })
    const receipt = await collector.ingestBatch(
      { ...context, now: new Date(at) },
      {
        scope: f.bootstrap.scope,
        sourceId,
        batch: {
          format: 'ai-cost-dashboard/decision-fact-batch',
          version: 1,
          scope: f.bootstrap.scope,
          sourceId,
          cursor: checkpoint!.cursor,
          nextCursor: randomUUID(),
          watermark: at,
          dataThrough: at,
          hasMore: false,
          records: [correctDecisionFact(old, '2', { data: { ...old.data, amount: '12000000' } })],
        },
      },
    )
    expect(receipt.receipt.status).toBe('applied')
    expect(await reader.replay({ ...context, now: new Date(at) }, value)).toEqual(value)
  })
})
