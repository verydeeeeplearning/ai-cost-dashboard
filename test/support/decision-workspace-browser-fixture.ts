import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID } from './platform-db'
import { callRoute } from './http'
import { makeDecisionFact } from './decision-facts'
import { syntheticScenario } from './application'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createAutomaticDecisionWorkflowRoutes } from '@/infrastructure/http/routes/enterprise-automatic-decision-workflow-api'
import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'

/** 합성 원천을 실제 격리 SQL·HTTP 명령으로 저장합니다. 운영 고객·외부 feed는 연결하지 않습니다. */
export async function createDecisionWorkspaceBrowserFixture(reconcilePartialInvoice = false) {
  const f = await createProjectHttpFixture()
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const at = '2026-10-10T00:00:00.000Z'
    const period = makeDecisionFact().effectivePeriod
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      requestNow: () => new Date(at),
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        tca: true,
      }),
      createDefaultScenario: {
        execute: async () => ({ ok: true as const, value: syntheticScenario() }),
      },
    }
    const services = createEnterpriseServiceRoutes(deps)
    const caseRoutes = createEnterpriseDecisionRoutes(deps)
    const autoRoutes = createAutomaticDecisionWorkflowRoutes(deps)
    const workspaceRoutes = createEnterpriseDecisionViewRoutes(deps)
    const context = {
      actor: await deps.currentActor.current(),
      requestId: randomUUID(),
      now: new Date(at),
    }
    const response = await callRoute(
      services.servicesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
        dataMode: 'demo',
        name: '상담 지원',
        purpose: '상담 지원의 운영 비용과 품질을 확인합니다.',
        ownerRole: '운영 책임자',
        consumerScope: '합성 시연',
        effectivePeriod: period,
      }),
      { organizationId: ORG_ID },
    )
    assert.equal(response.status, 201)
    const service = response.body as { service: { id: string }; revision: { id: string } }
    const sourceId = `synthetic-${randomUUID()}`
    const usage = makeDecisionFact({
      sourceId,
      data: {
        providerKey: 'synthetic',
        modelKey: 'synthetic',
        quantity: '100000',
        unit: 'request',
        inputTokens: null,
        outputTokens: null,
        cachedTokens: null,
      },
    })
    const bill = makeDecisionFact({
      sourceId,
      sourceRecordKey: 'bill-1',
      kind: 'billing',
      provenanceRefs: [
        { sourceId, sourceRecordKey: usage.sourceRecordKey, sourceRevision: usage.sourceRevision },
      ],
      data: {
        economicEventKey: 'bill-1',
        usageRecordKey: usage.sourceRecordKey,
        amount: '11000000',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: reconcilePartialInvoice,
        paidAt: null,
        ...(reconcilePartialInvoice
          ? {
              coverage: {
                policy: 'uniform_quantity/1' as const,
                populationKey: 'support',
                unit: 'request' as const,
                start: '0',
                end: '100000',
                moneyMinorUnit: '1',
                usage: {
                  sourceId,
                  sourceRecordKey: usage.sourceRecordKey,
                  sourceRevision: usage.sourceRevision,
                  payloadHash: usage.payloadHash,
                },
              },
            }
          : {}),
      },
    })
    assert.equal(bill.kind, 'billing')
    const records = [usage, bill]
    if (reconcilePartialInvoice && bill.kind === 'billing') {
      records.push(
        makeDecisionFact({
          sourceId,
          sourceRecordKey: 'confirmed-bill',
          kind: 'billing',
          provenanceRefs: bill.provenanceRefs,
          data: {
            ...bill.data,
            estimated: false,
            amount: '7920000',
            coverage: { ...bill.data.coverage!, end: '60000' },
          },
        }),
      )
    }
    const collector = new IngestDecisionFacts({
      unitOfWork,
      ids: deps.ids,
      hasher: deps.hasher,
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
          throw new Error('합성 push fixture입니다.')
        },
      },
    })
    const ingested = await collector.ingestBatch(context, {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor: null,
        nextCursor: randomUUID(),
        watermark: at,
        dataThrough: at,
        hasMore: false,
        records,
      },
    })
    assert.equal(ingested.receipt.status, 'applied')
    await new DecisionFeedMappings({
      unitOfWork,
      hasher: deps.hasher,
      ids: deps.ids,
      clock: { now: () => at },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    }).save(context, {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '합성 상담 지원 비용 전체 연결',
        syntheticDependency: true,
        segments: [
          {
            period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              { serviceId: service.service.id, serviceRevisionId: service.revision.id, share: '1' },
            ],
          },
        ],
      },
    })
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const created = await callRoute(
      caseRoutes.casesCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/decision-cases`, 'POST', {
        dataMode: 'demo',
        name: '상담 지원 방식 검토',
        purpose: '상담 지원의 비용과 품질을 비교해 API 구성을 바꿀지 검토합니다.',
        decisionType: 'operating_model',
        ownerRole: '운영 책임자',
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
        candidates: [
          { key: 'current', name: '현행 상담 지원', changeType: 'status_quo' },
          { key: 'change', name: 'API 구성 개선', changeType: 'api' },
        ].map((candidate) => ({
          ...candidate,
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
    assert.equal(created.status, 201)
    const view = created.body as DecisionCaseViewDto
    const saved = await callRoute(
      autoRoutes.decisionWorkflowAutomaticFreeze,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/evaluations/workflow/automatic`,
        'POST',
        { dataMode: 'demo', expectedCaseRevisionId: view.revision.id },
      ),
      { organizationId: ORG_ID, caseId: view.decisionCase.id },
    )
    assert.equal(saved.status, 201)
    const evaluation = saved.body as StoredDecisionWorkflowEvaluation
    assert.equal(evaluation.document.result.syntheticDependency, true)
    const baseline = evaluation.document.result.alternativeResults.find(
      (row) => row.alternativeRevisionId === view.revision.baselineAlternativeRevisionId,
    )!
    assert.equal(baseline.totalCost.status, 'unknown')
    assert.equal(
      baseline.totalCost.status === 'unknown' && baseline.totalCost.knownPartial?.amount,
      reconcilePartialInvoice ? '12320000' : '11000000',
    )
    if (reconcilePartialInvoice) {
      const input = evaluation.document.result.inputManifest.tcaInputs[0]!
      const snapshot = await unitOfWork.readSnapshot((tx) =>
        tx.inputSnapshots!.getByBoundary(scope, input.boundaryRevisionId),
      )
      assert.equal(snapshot?.version, 2)
      assert.equal(snapshot?.costPolicyVersion, 'decision-fact-costs/2')
    }
    return {
      f,
      deps,
      workspaceRoutes,
      autoRoutes,
      caseRoutes,
      close: () => f.database.close(),
      bootstrap: {
        scope,
        caseId: view.decisionCase.id,
        evaluationRunId: evaluation.id,
        reconciliation: reconcilePartialInvoice,
      },
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
