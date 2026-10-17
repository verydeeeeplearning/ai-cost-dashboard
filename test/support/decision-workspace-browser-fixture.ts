import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID, USER_ID } from './platform-db'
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
import { ServiceOutcomes } from '@/application/enterprise/use-cases/service-outcomes'
import { DecisionServiceQualityBindings } from '@/application/enterprise/use-cases/decision-service-quality-bindings'
import { decisionServiceQualityBindingCodec } from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import {
  EnterpriseOperations,
  recordOperatingAudit,
} from '@/application/enterprise/use-cases/enterprise-operations'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import type { DecisionServiceQualityBinding } from '@/application/enterprise/dtos/decision-service-quality'
import { operatingRecordFixture } from './enterprise-operations-fixtures'

/** 합성 원천을 실제 격리 SQL·HTTP 명령으로 저장합니다. 운영 고객·외부 feed는 연결하지 않습니다. */
export async function createDecisionWorkspaceBrowserFixture(
  reconcilePartialInvoice = false,
  options: {
    readonly planning?: boolean
    readonly quality?: boolean
    readonly multiRole?: boolean
    readonly omitPublicMacroSource?: boolean
  } = {},
) {
  const f = await createProjectHttpFixture()
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const qualityEnabled = options.planning === true || options.quality === true
    const at = qualityEnabled ? '2026-10-11T01:00:00.000Z' : '2026-10-10T00:00:00.000Z'
    const period = makeDecisionFact().effectivePeriod
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db, () => at)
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
        operations: options.planning === true,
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
    let definition: OutcomeDefinitionRevision | null = null
    let requirement: WorkloadRequirementRevision | null = null
    let qualityBinding: DecisionServiceQualityBinding | null = null
    let qualityRegistration: Awaited<
      ReturnType<DecisionServiceQualityBindings['register']>
    > | null = null
    if (qualityEnabled) {
      const outcomes = new ServiceOutcomes(deps)
      definition = (await outcomes.save(context, {
        scope,
        serviceId: service.service.id,
        parentRevisionId: null,
        kind: 'outcome_definition',
        fields: {
          status: 'complete',
          outcomeKind: 'joint_quality_slo',
          outcomeUnit: 'resolved_request',
          unit: 'request',
          period,
          populationId: 'support-all',
          deduplicationRule: 'outcome_id',
          completionRule: '합성 시연: 최종 완료한 상담 요청을 셉니다.',
          qualityRule: '합성 시연: 같은 요청의 업무 품질 기준 통과를 관측합니다.',
          sloRule: '합성 시연: 같은 요청의 E2E 시간 기준 통과를 관측합니다.',
          maxAttempts: 2,
          reworkDeadline: period.end,
          humanReviewPolicy: '합성 시연: 검수 공수를 비용에 포함합니다.',
          failurePolicy: '합성 시연: 실패·포기·취소를 성공으로 바꾸지 않습니다.',
        },
      })) as OutcomeDefinitionRevision
      requirement = (await outcomes.save(context, {
        scope,
        serviceId: service.service.id,
        parentRevisionId: null,
        kind: 'requirement',
        fields: {
          definitionRevisionId: definition.id,
          status: 'complete',
          period,
          populationId: definition.populationId,
          unit: 'request',
          minimumQualityScore: '0.9',
          maximumE2eMs: '1000',
          maximumAttempts: 2,
        },
      })) as WorkloadRequirementRevision
      qualityBinding = {
        definitionKey: 'service-completion/v1',
        definitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        policyVersion: 'decision-service-quality-binding/1',
      }
      qualityRegistration = await new DecisionServiceQualityBindings({
        ...deps,
        codec: decisionServiceQualityBindingCodec,
      }).register(context, {
        scope,
        fields: {
          serviceRevisionId: service.revision.id,
          definitionKey: qualityBinding.definitionKey,
          definitionRevisionId: definition.id,
          requirementRevisionId: requirement.id,
          reason: '같은 합성 상담 요청의 공동 품질 정의를 명시적으로 연결합니다.',
        },
      })
    }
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
    if (qualityEnabled && definition)
      records.push(
        makeDecisionFact({
          sourceId,
          sourceRecordKey: 'outcome-1',
          kind: 'outcome',
          effectivePeriod: period,
          eventTime: period.start,
          completeness: 'partial',
          missingFields: ['unmeasured_quality_requests'],
          data: {
            definitionKey: 'service-completion/v1',
            populationId: definition.populationId,
            populationCount: '100000',
            completedCount: '99960',
            eligibleCount: '100000',
            missingCount: '1000',
            qualityPassedCount: '94000',
            sloPassedCount: '97000',
            jointPassedCount: '92070',
            latencyP95Ms: '900',
            jointBasis: 'direct_joint',
            sampleMethod: 'synthetic_sample',
          },
        }),
      )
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
        outcomeDefinitionRevisionId: definition?.id ?? null,
        requirementRevisionId: requirement?.id ?? null,
        costBoundaryRevisionId: null,
        reviewPolicyRevisionId: null,
        deadline: null,
        constraints: [],
        baselineKey: 'current',
        candidates: [
          { key: 'current', name: '현행 상담 지원', changeType: 'status_quo' },
          { key: 'change', name: 'API 구성 개선', changeType: 'api' },
          ...(options.planning
            ? [{ key: 'gpu', name: 'GPU 운영 검토', changeType: 'self_hosted' }]
            : []),
        ].map((candidate) => ({
          ...candidate,
          period,
          costCoverage: 'unknown',
          missingCostFields: [],
          qualityRatio: null,
          outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
          assumptions: qualityEnabled
            ? [
                {
                  field: 'operating_model',
                  statement:
                    '합성 시연의 운영 가정입니다. 고객 실측이나 대안 품질 검증이 아닙니다.',
                },
              ]
            : [],
          evidence: [],
          components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
        })),
      }),
      { organizationId: ORG_ID },
    )
    assert.equal(created.status, 201, JSON.stringify(created.body))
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
    assert.equal(saved.status, 201, JSON.stringify(saved.body))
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
    const decisions = new EnterpriseDecisions(deps)
    let planning = null
    let hydrator: HydrateDecisionSensitivity | null = null
    if (options.planning && definition && requirement && qualityBinding) {
      const presence = await f.database.client.query<{ name: string | null }>(
        "select to_regclass('enterprise_operating_records') as name",
      )
      assert.equal(
        presence.rows[0]?.name,
        'enterprise_operating_records',
        '정식 0033 migration이 필요합니다.',
      )
      const operatingUow = new DrizzleEnterpriseOperatingUnitOfWork(f.database.db, () => at)
      const operations = new EnterpriseOperations({
        ...deps,
        unitOfWork: operatingUow,
        audit: recordOperatingAudit,
      })
      await f.database.client.query(
        "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
        [USER_ID],
      )
      const evidenceDeps = {
        uow: { run: unitOfWork.run.bind(unitOfWork) },
        clock: { now: () => at },
        ids: deps.ids,
        hasher: deps.hasher,
      }
      const publicSources = []
      for (const plan of preparePublishedPublicEconomicSources()) {
        if (
          options.omitPublicMacroSource &&
          plan.revisionId === 'ecos-base-rate-722Y001-0101000-20241128-20261012'
        )
          continue
        const source = await new ReviseEnterpriseEvidence(evidenceDeps).execute(
          context.actor,
          { scope: 'public' },
          plan.source,
        )
        const rights = await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
          context.actor,
          { scope: 'public' },
          source.source.id,
          plan.rights,
          { revisionId: null, generation: 0 },
        )
        const state = await new ChangeEnterpriseEvidenceState(evidenceDeps).execute(
          context.actor,
          { scope: 'public' },
          source.source.id,
          { state: 'available', reasonCode: 'PUBLIC_LICENSE_VERIFIED' },
          { revisionId: null, generation: 0 },
        )
        publicSources.push({ revisionId: plan.revisionId, source, rights, state })
      }
      const publicReferences = new PublishedDecisionAnalysisPublicInputs(unitOfWork)
      const publicInputs = await unitOfWork.readSnapshot((tx) =>
        publicReferences.read(
          context,
          {
            scope,
            period,
            temporalPolicy: 'snapshot_reference',
            purpose: 'process',
            priceIds: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'].flatMap((modelId) =>
              ['input_token', 'output_token'].map(
                (dimension) => `gemini-api-2026-10-11:${modelId}:${dimension}`,
              ),
            ),
            fxId: 'ecb-fx-2026-10-09:USD-KRW',
          },
          tx,
        ),
      )
      assert.ok(publicInputs.fx)
      const fixedPrice = (index: number, dimension: 'input_token' | 'output_token') => {
        const modelId = index === 0 ? 'gemini-2.5-flash' : 'gemini-2.5-flash-lite'
        const price = publicInputs.prices.find(
          (v) => v.id === `gemini-api-2026-10-11:${modelId}:${dimension}`,
        )!.price
        return Money.of(
          Decimal.parse(price.rate)
            .times(Decimal.fromInteger(1000000))
            .dividedBy(Decimal.parse(price.unitQuantity))
            .times(Decimal.parse(publicInputs.fx!.rate)),
          'KRW',
        )
      }
      const privateContext = { scope: 'organization' as const, ...scope }
      const privateSource = await new ReviseEnterpriseEvidence(evidenceDeps).execute(
        context.actor,
        privateContext,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'synthetic_fixture',
            publisher: '계획 검증용 합성 자료',
            sourceLocation: 'upload:planning-operating-assumptions',
            accessMethod: 'upload',
            sourceUnit: 'KRW/person_minute',
            sourceSchemaVersion: 'planning-assumptions/1',
            catalogSourceId: null,
          },
        },
      )
      const privateRights = await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
        context.actor,
        privateContext,
        privateSource.source.id,
        {
          evidenceLocation: 'document:synthetic-internal-use',
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'allowed',
            internal_report: 'allowed',
            external_report: 'unconfirmed',
            redistribute: 'unconfirmed',
          },
          validFrom: null,
          validUntil: null,
          attribution: '합성 시연 자료',
          restrictions: ['고객 실측·승인·지급 자료가 아닙니다.'],
        },
        { revisionId: null, generation: 0 },
      )
      await new ChangeEnterpriseEvidenceState(evidenceDeps).execute(
        context.actor,
        privateContext,
        privateSource.source.id,
        { state: 'available', reasonCode: 'SYNTHETIC_FIXTURE_REVIEWED' },
        { revisionId: null, generation: 0 },
      )
      const raw = JSON.stringify({
        purpose: '합성 계획 검증',
        humanPricePerMinuteKRW: '400',
        additionalCostKRW: ['1000000', '1400000'],
        demand: '100000',
        inputTokensPerCall: '8192',
        outputTokensPerCall: '2048',
      })
      const rawBytes = new TextEncoder().encode(raw),
        rawHash = await deps.hasher.sha256Hex(raw)
      const privateEvidence = await new RecordEnterpriseEvidence(evidenceDeps).execute(
        context.actor,
        privateContext,
        {
          sourceRevisionId: privateSource.source.id,
          rightsRevisionId: privateRights.id,
          capture: {
            mode: 'stored',
            sourceLocation: privateSource.source.sourceLocation,
            storageLocation: `native:${rawHash}`,
            bodyStored: true,
            rawBytesHash: rawHash,
            capturedAt: at,
            mimeType: 'application/json',
            encoding: 'UTF-8',
            byteLength: rawBytes.byteLength,
          },
          storage: { kind: 'native' },
          fields: {
            obtainedBy: 'estimated',
            method: '합성 계획 가정',
            population: definition.populationId,
            measurementBoundary: '운영 공수와 추가 고정비 가정',
            originalUnit: 'KRW',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        rawBytes,
      )
      const applicability = await new RecordEnterpriseApplicability(evidenceDeps).execute(
        context.actor,
        privateContext,
        {
          evidenceContext: privateContext,
          evidenceRevisionId: privateEvidence.evidence.id,
          target: {
            type: 'business_service',
            entityId: service.service.id,
            revisionId: service.revision.id,
          },
          status: 'exact',
          reviewedAs: 'general_reference',
          differences: [],
          reason: '같은 합성 업무의 고정 계획 가정입니다.',
        },
      )
      const operatingEvidenceRef = {
        ...scope,
        scope: 'organization' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: privateEvidence.evidence.id,
        applicabilityRevisionId: applicability.id,
      }
      const operatingModels = []
      for (const [index, name] of [
        '현행 Flash 운영의 합성 가정',
        'Flash Lite 대안 운영의 합성 가정',
      ].entries()) {
        const record = operatingRecordFixture()
        let declaredModel = record.model
        if (options.multiRole && index === 1) {
          const step = record.model.steps[0]!
          declaredModel = {
            ...record.model,
            steps: [
              { ...step, roleId: 'reviewer' },
              {
                ...step,
                id: 'support',
                roleId: 'operator',
                predecessorStepIds: [step.id],
                retryPolicyId: null,
              },
            ],
            capacities: [
              {
                ...record.model.capacities[0]!,
                id: 'reviewer-capacity',
                capacitySourceId: 'monthly-reviewer',
                roleId: 'reviewer',
              },
              record.model.capacities[0]!,
            ],
            assignments: [
              { stepId: step.id, capacityId: 'reviewer-capacity', minutes: '60000' },
              { stepId: 'support', capacityId: 'operator-capacity', minutes: '60000' },
            ],
          }
        }
        const { scope: unusedModelScope, ...model } = declaredModel
        const { scope: unusedAssistedScope, ...assisted } = record.assisted
        void unusedModelScope
        void unusedAssistedScope
        const savedModel = await operations.save(context, {
          scope,
          fields: {
            kind: 'operating_model',
            name,
            serviceId: service.service.id,
            serviceRevisionId: service.revision.id,
            evidenceRefs: [operatingEvidenceRef],
            laborDatasetRevisionId: null,
            model: {
              ...model,
              period,
              populationId: definition.populationId,
              steps: model.steps.map((step) => ({
                ...step,
                inputUnit: 'request',
                outputUnit: 'request',
              })),
              capacities: model.capacities.map((capacity) => ({
                ...capacity,
                availableMinutes: '1000000',
              })),
            },
            assisted: {
              ...assisted,
              demand: {
                value: '100000',
                unit: 'request',
                period,
                populationId: definition.populationId,
              },
              inputTokensPerCall: '8192',
              outputTokensPerCall: '2048',
            },
            pricing: {
              inputPricePerMillion: fixedPrice(index, 'input_token'),
              outputPricePerMillion: fixedPrice(index, 'output_token'),
              humanPricePerMinute: Money.of(Decimal.parse('400'), 'KRW'),
              additionalCost: Money.of(Decimal.parse(index === 0 ? '1000000' : '1400000'), 'KRW'),
            },
          },
        })
        operatingModels.push(savedModel)
      }
      const alternatives = {
        baseline: view.alternatives[0]!,
        api: view.alternatives[1]!,
        gpu: view.alternatives[2]!,
      }
      hydrator = new HydrateDecisionSensitivity({
        unitOfWork,
        hasher: deps.hasher,
        ids: deps.ids,
        decisions,
        publicReferences,
        publicLaborReferences: new PublishedDecisionAnalysisLaborInputs(unitOfWork),
      })
      const modelSelection = {
        scope,
        caseId: view.decisionCase.id,
        caseRevisionId: view.revision.id,
        evaluationRunId: evaluation.id,
        temporalPolicy: 'snapshot_reference',
        demandDomain: { min: '50000', max: '200000' },
        demandMultiplier: '1',
        fxRevisionId: 'ecb-fx-2026-10-09:USD-KRW',
        alternatives: [
          {
            alternativeRevisionId: alternatives.baseline.id,
            operatingRevisionId: operatingModels[0]!.revision.id,
            inputPriceRevisionId: 'gemini-api-2026-10-11:gemini-2.5-flash:input_token',
            outputPriceRevisionId: 'gemini-api-2026-10-11:gemini-2.5-flash:output_token',
          },
          {
            alternativeRevisionId: alternatives.api.id,
            operatingRevisionId: operatingModels[1]!.revision.id,
            inputPriceRevisionId: 'gemini-api-2026-10-11:gemini-2.5-flash-lite:input_token',
            outputPriceRevisionId: 'gemini-api-2026-10-11:gemini-2.5-flash-lite:output_token',
          },
          {
            alternativeRevisionId: alternatives.gpu.id,
            operatingRevisionId: null,
            inputPriceRevisionId: null,
            outputPriceRevisionId: null,
          },
        ],
      } as const
      const analysisJobs = createDecisionAnalysisJobRoutes(deps)
      const {
        scope: unusedModelSelectionScope,
        caseId: unusedModelSelectionCase,
        ...modelBody
      } = modelSelection
      void unusedModelSelectionScope
      void unusedModelSelectionCase
      const modelResponse = await callRoute(
        analysisJobs.analysisModelFix,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/decision-cases/${view.decisionCase.id}/analysis-models`,
          'POST',
          { ...modelBody, dataMode: 'demo' },
        ),
        { organizationId: ORG_ID, caseId: view.decisionCase.id },
      )
      assert.equal(modelResponse.status, 201, JSON.stringify(modelResponse.body))
      const sensitivityModel = await unitOfWork.readSnapshot((tx) =>
        tx.analysisModels!.getByEvaluation(scope, evaluation.id),
      )
      assert.ok(sensitivityModel)
      assert.equal(
        (modelResponse.body as { sourceManifestHash: string }).sourceManifestHash,
        sensitivityModel.sourceManifestHash,
      )
      planning = {
        service,
        definition,
        requirement,
        qualityBinding,
        alternatives,
        operatingModels,
        publicSources,
        publicInputs,
        privateSource,
        privateRights,
        privateEvidence,
        applicability,
        sensitivityModel,
        modelSelection,
        analysisJobs,
      }
    }
    return {
      f,
      deps,
      workspaceRoutes,
      autoRoutes,
      caseRoutes,
      unitOfWork,
      context,
      clock: { now: () => at },
      decisions,
      qualitySetup:
        definition && requirement && qualityBinding && qualityRegistration
          ? { service, definition, requirement, qualityBinding, qualityRegistration }
          : null,
      planning,
      hydrator,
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

/** 계획 검증 전용 SQL fixture입니다. 제품 bootstrap이나 고객 검증 완료를 의미하지 않습니다. */
export async function createDecisionPlanningBrowserFixture(
  options: { readonly multiRole?: boolean; readonly omitPublicMacroSource?: boolean } = {},
) {
  const fixture = await createDecisionWorkspaceBrowserFixture(true, { planning: true, ...options })
  if (!fixture.planning || !fixture.hydrator) {
    await fixture.close()
    throw new Error('계획 fixture의 고정 원천이 없습니다.')
  }
  return {
    ...fixture,
    planning: fixture.planning,
    hydrator: fixture.hydrator,
    model: fixture.planning.sensitivityModel,
    analysisJobs: fixture.planning.analysisJobs,
    operatingRevisionIds: fixture.planning.operatingModels.map((value) => value.revision.id),
  }
}

/** G05 저장이 없어도 고정 품질을 읽을 수 있는 합성 SQL fixture입니다. */
export async function createDecisionQualityBrowserFixture() {
  const fixture = await createDecisionWorkspaceBrowserFixture(true, { quality: true })
  if (!fixture.qualitySetup) {
    await fixture.close()
    throw new Error('고정 품질 정책이 없습니다.')
  }
  return { ...fixture, qualitySetup: fixture.qualitySetup }
}
