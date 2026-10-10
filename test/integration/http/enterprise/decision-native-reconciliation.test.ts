import { calculateDecisionServiceCosts } from '@/application/enterprise/decision-service-costs'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import { calculateDecisionServiceCostsV1 } from '@/application/enterprise/decision-service-costs-v1'
import { createDecisionServiceInputSnapshot } from '@/application/enterprise/decision-service-input-snapshot'
import { reproduceTcaForArtifact } from '@/infrastructure/tca/engine-artifact-registry'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { USER_ID } from '../../../support/platform-db'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createAutomaticDecisionWorkflowRoutes } from '@/infrastructure/http/routes/enterprise-automatic-decision-workflow-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { DECISION_FACT_KINDS, type DecisionFact } from '@/domain/enterprise/decision-fact'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import { createProjectHttpFixture } from '../../../support/project-http'
import { makeDecisionFact, correctDecisionFact } from '../../../support/decision-facts'
import { ORG_ID } from '../../../support/platform-db'
import { syntheticScenario } from '../../../support/application'
import { callRoute } from '../../../support/http'
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const at = '2026-10-10T00:00:00.000Z',
  period = makeDecisionFact().effectivePeriod
describe('명시 coverage 대사부터 native TCA·workflow까지 실제 SQL·HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let routes: ReturnType<typeof createEnterpriseServiceRoutes>
  let automatic: ReturnType<typeof createAutomaticDecisionWorkflowRoutes>
  let view: DecisionCaseViewDto
  let service: { service: { id: string }; revision: { id: string } }
  let context: {
    actor: Awaited<ReturnType<typeof f.deps.currentActor.current>>
    requestId: string
    now: Date
  }
  let mappings: DecisionFeedMappings, collector: IngestDecisionFacts
  let sourceId: string, bill: DecisionFact, cursor: string | null
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
    context = {
      actor: await f.deps.currentActor.current(),
      requestId: randomUUID(),
      now: new Date(at),
    }
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        tca: true,
        decisions: true,
        decision_evaluations: true,
      }),
    }
    routes = createEnterpriseServiceRoutes(deps)
    automatic = createAutomaticDecisionWorkflowRoutes({
      ...deps,
      createDefaultScenario: { execute: async () => ({ ok: true, value: syntheticScenario() }) },
    })
    const created = await callRoute(
      routes.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '상담',
        purpose: '입력 자동 연결',
        ownerRole: '운영',
        consumerScope: '고객',
        effectivePeriod: { ...period, start: '2026-08-01T00:00:00.000Z' },
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    service = created.body as typeof service
    sourceId = `synthetic-${randomUUID()}`
    cursor = null
    collector = new IngestDecisionFacts({
      unitOfWork: uow,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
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
    bill = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'bill-1',
      kind: 'billing',
      data: {
        economicEventKey: 'bill-1',
        usageRecordKey: null,
        amount: '100',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    })
    await ingest([bill])
    mappings = new DecisionFeedMappings({
      unitOfWork: uow,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '자동 업무 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.6',
              },
            ],
          },
        ],
      },
    })
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await f.database.close()
  })
  async function ingest(records: readonly DecisionFact[], hasMore = false) {
    const next = randomUUID()
    const receipt = await collector.ingestBatch(context, {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor,
        nextCursor: next,
        watermark: at,
        dataThrough: at,
        hasMore,
        records,
      },
    })
    expect(receipt.receipt.status).toBe('applied')
    cursor = next
    return receipt
  }
  async function withUsage(unit: 'request' | 'token' | 'gpu_hour' = 'request') {
    const usage = makeDecisionFact({
      sourceId,
      data: {
        providerKey: 'synthetic',
        modelKey: 'synthetic',
        quantity: '100',
        unit,
        inputTokens: null,
        outputTokens: null,
        cachedTokens: null,
      },
    })
    bill = correctDecisionFact(bill, '2', {
      data: { ...bill.data, usageRecordKey: usage.sourceRecordKey },
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
      ],
    } as Partial<DecisionFact>)
    await ingest([usage, bill])
    return usage
  }
  beforeEach(async () => {
    const deps = {
      ...f.deps,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
    }
    const target = {
      type: 'service',
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const response = await callRoute(
      createEnterpriseDecisionRoutes(deps).casesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/decision-cases`, 'POST', {
        dataMode: 'demo',
        name: '자동 기준안',
        purpose: '비용 고정',
        decisionType: 'operating_model',
        ownerRole: '운영',
        targets: [target],
        period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        reviewPolicyRevisionId: null,
        deadline: null,
        constraints: [],
        baselineKey: 'current',
        candidates: ['current', 'change'].map((key) => ({
          key,
          name: key,
          changeType: key === 'current' ? 'status_quo' : 'api',
          period,
          costCoverage: 'unknown',
          missingCostFields: [],
          qualityRatio: null,
          outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
          assumptions: [],
          evidence: [],
          components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
        })),
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(201)
    view = response.body as DecisionCaseViewDto
    await withUsage()
  })
  const params = () => ({ organizationId: ORG_ID, caseId: view.decisionCase.id })
  const path = () =>
    `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`
  const body = () => ({ dataMode: 'demo', expectedCaseRevisionId: view.revision.id })
  const run = (key: string = randomUUID(), input = body()) =>
    callRoute(
      automatic.decisionWorkflowAutomaticFreeze,
      f.request(path(), 'POST', input, key),
      params(),
    )
  async function coverage() {
    if (bill.kind !== 'billing') throw new Error('billing fixture입니다.')
    const usage = makeDecisionFact({ sourceId })
    const ref = {
      sourceId,
      sourceRecordKey: usage.sourceRecordKey,
      sourceRevision: usage.sourceRevision,
    }
    const scopeCoverage = {
      policy: 'uniform_quantity/1' as const,
      populationKey: 'support',
      unit: 'request' as const,
      start: '0',
      end: '100',
      moneyMinorUnit: '1',
      usage: { ...ref, payloadHash: usage.payloadHash },
    }
    bill = correctDecisionFact(bill, '3', {
      data: { ...bill.data, estimated: true, coverage: scopeCoverage },
    } as Partial<DecisionFact>)
    const confirmed = makeDecisionFact({
      ...bill,
      sourceRecordKey: 'confirmed',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: {
        ...bill.data,
        estimated: false,
        amount: '72',
        coverage: { ...scopeCoverage, end: '60' },
      },
    } as Partial<DecisionFact>)
    await ingest([bill, confirmed])
    return confirmed
  }
  function baseline(fixed: StoredDecisionWorkflowEvaluation) {
    return fixed.document.result.alternativeResults.find(
      (row) => row.alternativeRevisionId === view.revision.baselineAlternativeRevisionId,
    )!
  }
  it('100건 중60건 확정·40건 잔여를 서비스 배부 뒤67원으로 native/TCA/workflow에 고정한다', async () => {
    await coverage()
    const replayKey = randomUUID()
    const saved = await run(replayKey)
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const fixed = saved.body as StoredDecisionWorkflowEvaluation
    expect(baseline(fixed).totalCost).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '67', currency: 'KRW' },
    })
    expect(fixed.document.result.fullTcaRanking).toBeNull()
    const snapshots = await f.database.client.query<{
      document: { version: number; costPolicyVersion: string }
    }>('select document from enterprise_decision_input_snapshots')
    expect(snapshots.rows[0]!.document).toMatchObject({
      version: 2,
      costPolicyVersion: 'decision-fact-costs/2',
    })
    const storedLines = await f.database.client.query<{ payload: Record<string, unknown> }>(
      'select payload from tca_cost_line_revisions',
    )
    const payload = structuredClone(storedLines.rows[0]!.payload)
    payload.originalAmount = { status: 'calculated', value: { amount: '68', currency: 'KRW' } }
    await expect(
      f.database.client.query('select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5)', [
        (payload as { boundaryRevisionId: string }).boundaryRevisionId,
        ORG_ID,
        'demo',
        JSON.stringify(payload),
        at,
      ]),
    ).rejects.toThrow('exact reconciled coverage amount required')
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const denied = await run(replayKey)
    expect(denied.status).toBe(403)
    expect(JSON.stringify(denied.body)).not.toContain('knownPartial')
  })
  it('overlap은 unknown을 유지하고 정정·credit은 새67→69에만 반영하며 과거hash는 보존한다', async () => {
    const confirmed = await coverage()
    if (confirmed.kind !== 'billing') throw new Error('billing fixture입니다.')
    const first = await run()
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const oldFixed = first.body as StoredDecisionWorkflowEvaluation
    const oldSnapshot = await f.database.client.query(
      'select document from enterprise_decision_input_snapshots',
    )
    const overlap = makeDecisionFact({
      ...confirmed,
      sourceRecordKey: 'overlap',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: {
        ...confirmed.data,
        amount: '60',
        coverage: { ...confirmed.data.coverage!, start: '40', end: '100' },
      },
    } as Partial<DecisionFact>)
    await ingest([overlap])
    const blocked = await run()
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(201)
    const blockedFixed = blocked.body as StoredDecisionWorkflowEvaluation
    expect(baseline(blockedFixed).totalCost).toMatchObject({ status: 'unknown' })
    expect(baseline(blockedFixed).totalCost).not.toHaveProperty('knownPartial')
    expect(blockedFixed.document.result.fullTcaRanking).toBeNull()
    const { coverage: omitted, ...data } = confirmed.data
    void omitted
    const credit = makeDecisionFact({
      ...confirmed,
      sourceRecordKey: 'credit',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: { ...data, amount: '-5', chargeType: 'credit' },
    } as Partial<DecisionFact>)
    await ingest([
      correctDecisionFact(overlap, '2', { operation: 'cancel' }),
      correctDecisionFact(confirmed, '2', {
        data: { ...confirmed.data, amount: '80' },
      } as Partial<DecisionFact>),
      credit,
    ])
    const next = await run()
    expect(next.status, JSON.stringify(next.body)).toBe(201)
    expect(baseline(next.body as StoredDecisionWorkflowEvaluation).totalCost).toMatchObject({
      knownPartial: { amount: '69' },
    })
    const stillOld = await uow.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, oldFixed.id),
    )
    expect(stillOld?.document).toEqual(oldFixed.document)
    const stored = await f.database.client.query(
      'select document from enterprise_decision_input_snapshots',
    )
    expect(stored.rows).toEqual(expect.arrayContaining(oldSnapshot.rows))
  })
  it('별도 credit-only 사건은 다른 coverage 사건과 함께 v2에 저장해도 SQL·workflow에서 미확인으로 남긴다', async () => {
    const confirmed = await coverage()
    if (confirmed.kind !== 'billing') throw new Error('billing fixture입니다.')
    const { coverage: omitted, ...data } = confirmed.data
    void omitted
    const credit = makeDecisionFact({
      ...confirmed,
      sourceRecordKey: 'separate-credit',
      sourceRevision: '1',
      operation: 'upsert',
      supersedes: null,
      data: {
        ...data,
        economicEventKey: 'separate-credit-event',
        chargeType: 'credit',
        amount: '-5',
      },
    } as Partial<DecisionFact>)
    await ingest([credit])
    const saved = await run()
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const fixed = saved.body as StoredDecisionWorkflowEvaluation
    expect(baseline(fixed).totalCost).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '67' },
    })
    expect(fixed.document.result.fullTcaRanking).toBeNull()
    const stored = await f.database.client.query<{ payload: Record<string, unknown> }>(
      "select payload from tca_cost_line_revisions where payload->'sourceDecisionFact'->'fact'->>'sourceRecordKey'='separate-credit'",
    )
    expect(stored.rows).toHaveLength(1)
    const payload = structuredClone(stored.rows[0]!.payload)
    expect(payload.originalAmount).toMatchObject({ status: 'unknown' })
    expect(payload.originalAmount).not.toHaveProperty('knownPartial')
    const args = (value: Record<string, unknown>) => [
      value.boundaryRevisionId,
      ORG_ID,
      'demo',
      JSON.stringify(value),
      at,
    ]
    await expect(
      f.database.client.query(
        'select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5)',
        args(payload),
      ),
    ).resolves.toBeDefined()
    payload.originalAmount = { status: 'calculated', value: { amount: '0', currency: 'KRW' } }
    await expect(
      f.database.client.query(
        'select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5)',
        args(payload),
      ),
    ).rejects.toThrow('ambiguous reconciliation cannot expose an amount')
  })
  it('서비스 배부1원과 coverage 최소단위10원이 맞지 않으면 TS와 실제 SQL 모두0원 투영을 거부한다', async () => {
    const confirmed = await coverage()
    if (bill.kind !== 'billing') throw new Error('billing fixture입니다.')
    expect((await run()).status).toBe(201)
    const stored = await f.database.client.query<{ payload: Record<string, unknown> }>(
      'select payload from tca_cost_line_revisions',
    )
    const payload = structuredClone(stored.rows[0]!.payload)
    const previous = await uow.readSnapshot((tx) =>
      tx.feedMappings!.current(scope, sourceId, bill.serviceKey),
    )
    expect(previous).not.toBeNull()
    await mappings.save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: previous!.id,
      expectedGeneration: previous!.revisionNo,
      fields: {
        reason: '배부 후 coverage 최소단위 정합성',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: service.service.id,
                serviceRevisionId: service.revision.id,
                share: '0.01',
              },
            ],
          },
        ],
      },
    })
    bill = correctDecisionFact(bill, '4', {
      data: { ...bill.data, coverage: { ...bill.data.coverage!, moneyMinorUnit: '10' } },
    } as Partial<DecisionFact>)
    await ingest([bill, correctDecisionFact(confirmed, '2', { operation: 'cancel' })])
    const inputs = await new ReadDecisionServiceInputs({
      unitOfWork: uow,
      hasher: f.deps.hasher,
    }).execute(context, { scope, serviceId: service.service.id, period })
    const entry = inputs.entries.find(
      (value) => value.fact?.sourceRecordKey === 'bill-1' && value.state === 'current',
    )!
    expect(
      entry.allocation?.allocations.find((row) => row.serviceId === service.service.id)?.value,
    ).toBe('1')
    await expect(
      calculateDecisionServiceCosts(
        inputs,
        { currency: 'KRW', recognitionBasis: 'period_cost' },
        context,
        f.deps.hasher,
      ),
    ).rejects.toThrow('원천 금액은 배부 최소 단위에 맞아야 한다.')
    const factPin = {
      sourceId: bill.sourceId,
      sourceRecordKey: bill.sourceRecordKey,
      sourceRevision: bill.sourceRevision,
      payloadHash: bill.payloadHash,
      recordId: entry.capturedId!,
    }
    const mapping = { revisionId: entry.mapping!.id, payloadHash: entry.mapping!.payloadHash }
    const oldSource = payload.sourceDecisionFact as Record<string, unknown>
    payload.sourceDecisionFact = {
      ...oldSource,
      inputFingerprint: inputs.fingerprint,
      fact: factPin,
      mapping,
      history: entry.lineage.revisions,
      limitations: [],
      reconciliation: {
        policyVersion: 'decision-cost-reconciliation/1',
        resultHash: 'a'.repeat(64),
        inputs: [{ fact: factPin, mapping, history: entry.lineage.revisions, limitations: [] }],
      },
    }
    payload.originalAmount = { status: 'calculated', value: { amount: '0', currency: 'KRW' } }
    await expect(
      f.database.client.query('select validate_tca_decision_fact_source($1,$2,$3,$4::jsonb,$5)', [
        payload.boundaryRevisionId,
        ORG_ID,
        'demo',
        JSON.stringify(payload),
        at,
      ]),
    ).rejects.toThrow('service amount must fit coverage minor unit')
  })
  it('v1 native 원장·snapshot·TCA는 보관된 e2b887 엔진으로 SQL 재현하고 새 v2 고정 뒤에도 hash가 같다', async () => {
    const oldArtifact = 'e2b887b09c54fe6b3ace2cfcc1fbff32588d161740f7054df4046612ff924ff5'
    const inputs = await new ReadDecisionServiceInputs({
      unitOfWork: uow,
      hasher: f.deps.hasher,
    }).execute(context, { scope, serviceId: service.service.id, period })
    const costs = await calculateDecisionServiceCostsV1(
      inputs,
      { currency: 'KRW', recognitionBasis: 'period_cost' },
      context,
      f.deps.hasher,
      oldArtifact,
    )
    const snapshot = await createDecisionServiceInputSnapshot(inputs, costs, context, f.deps.hasher)
    await uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...scope,
        id: costs.ledger.entityId,
        generation: 0,
        currentRevisionId: null,
        createdAt: at,
        updatedAt: at,
        createdBy: USER_ID,
      })
      await tx.costLedgers.insertBoundaryRevision(costs.boundary)
      for (const line of costs.ledger.lines) await tx.costLedgers.insertCostLineRevision(line)
      expect(
        await tx.costLedgers.saveLedgerRevision(scope, {
          revision: costs.ledger,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await tx.inputSnapshots!.insert(snapshot)
    })
    const scenario: ScenarioInput7 = {
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...scope,
        boundaryRevisionId: costs.boundary.id,
        boundaryHash: costs.boundary.payloadHash,
        ledgerRevisionId: costs.ledger.id,
        ledgerHash: costs.ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    }
    const document = await reproduceTcaForArtifact(
      {
        version: 3,
        engineVersion: 'tca-1.0.0',
        policyVersion: 'tca-recognition/1',
        engineArtifactHash: oldArtifact,
      },
      { input: scenario, boundary: costs.boundary, ledger: costs.ledger },
      f.deps.hasher,
    )
    const id = randomUUID()
    // 구 엔진 고정 문서가 DB에 남아 있는 상태를 만들며 신규 freeze의 현재 엔진 조건은 우회하지 않습니다.
    await f.database.client.query(
      'insert into tca_evaluations(id,organization_id,data_mode,boundary_revision_id,ledger_revision_id,definition_revision_id,definition_service_id,engine_version,policy_version,input_hash,result_hash,fingerprint,document,created_by,created_at) values($1,$2,$3,$4,$5,null,null,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)',
      [
        id,
        ORG_ID,
        'demo',
        costs.boundary.id,
        costs.ledger.id,
        document.engineVersion,
        document.policyVersion,
        document.inputHash,
        document.resultHash,
        document.fingerprint,
        JSON.stringify(document),
        USER_ID,
        at,
      ],
    )
    const readOld = async () =>
      uow.readSnapshot(async (tx) => {
        expect(await tx.inputSnapshots!.getByLedger(scope, costs.ledger.id)).toEqual(snapshot)
        expect((await tx.costLedgers.getLedgerRevision(scope, costs.ledger.id))?.payloadHash).toBe(
          costs.ledger.payloadHash,
        )
        const fixed = await new TcaEvaluations({
          ...f.deps,
          unitOfWork: uow,
          currentAccess: tx.currentAccess,
          capabilities: enterpriseCapabilities({ tca: true }),
        }).readForDecision(
          context,
          scope,
          { runId: id, fingerprint: document.fingerprint },
          tx,
          'read',
        )
        expect(fixed.record.document).toEqual(document)
      })
    await readOld()
    await coverage()
    expect((await run()).status).toBe(201)
    await readOld()
  })
})
