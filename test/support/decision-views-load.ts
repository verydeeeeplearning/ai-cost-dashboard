import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from './project-http'
import { makeDecisionFact } from './decision-facts'
import { callRoute } from './http'
import { createPerformanceQueryCounter } from './performance-query-counter'
import { ORG_ID } from './platform-db'
import { syntheticScenario } from './application'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PrepareSyntheticCompanySettings } from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import { createFixedSyntheticCompanyProfiles } from '@/infrastructure/enterprise/fixed-synthetic-company-profiles'
import { syntheticCompanySettingsCodec } from '@/infrastructure/persistence/synthetic-company-settings-schema'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createAutomaticDecisionWorkflowRoutes } from '@/infrastructure/http/routes/enterprise-automatic-decision-workflow-api'
import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import { createDecisionHomeRoute } from '@/infrastructure/http/routes/enterprise-decision-home-api'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import { createDecisionFollowupViewRoute } from '@/infrastructure/http/routes/enterprise-decision-followup-view-api'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createDecisionFollowupServices } from '@/infrastructure/enterprise/decision-followup-services'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'

export const DECISION_VIEW_LOAD_PERIOD = {
  start: '2025-10-01T00:00:00.000Z',
  end: '2026-10-01T00:00:00.000Z',
  timeZone: 'UTC',
}
export type DecisionViewLoadScreen = 'D01' | 'D02' | 'D03' | 'D04'
/** 모든 업무·일별 사실·매핑·평가는 정상 명령으로 저장합니다. smoke 규모는 성능 목표 규모로 집계하지 않습니다. */
export async function createDecisionViewsLoadFixture(
  serviceCount = 50,
  onProgress?: (value: {
    phase: 'services' | 'facts' | 'evaluations' | 'evaluation_stage'
    stage?: string
    stageMilliseconds?: number
    executedSqlCount?: number
    completed: number
    total: number
    elapsedMilliseconds: number
  }) => void,
) {
  const seedStart = performance.now()
  if (!Number.isSafeInteger(serviceCount) || serviceCount < 1 || serviceCount > 50)
    throw new Error('업무 수는 1~50이어야 합니다.')
  const queryCounter = createPerformanceQueryCounter()
  const f = await createProjectHttpFixture((query) => queryCounter.record(query))
  try {
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const now = new Date(),
      at = now.toISOString(),
      period = DECISION_VIEW_LOAD_PERIOD
    const commonUnit = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const base = {
      ...f.deps,
      unitOfWork: commonUnit,
      requestNow: () => new Date(),
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        measurements: true,
        values: true,
        tca: true,
      }),
      createDefaultScenario: {
        execute: async () => ({ ok: true as const, value: syntheticScenario() }),
      },
    }
    const decisions = new EnterpriseDecisions(base)
    const followup = {
      hasher: base.hasher,
      ids: base.ids,
      capabilities: base.capabilities,
      decisions,
    }
    const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.database.db, followup)
    const deps = {
      ...base,
      unitOfWork,
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
      idempotency: {
        ...f.deps.idempotency,
        unitOfWork,
        store: new DrizzleIdempotencyStore(f.database.db),
      },
    }
    const context = { actor: await base.currentActor.current(), requestId: randomUUID(), now }
    const serviceRoutes = createEnterpriseServiceRoutes(deps),
      cases = createEnterpriseDecisionRoutes(deps),
      automatic = createAutomaticDecisionWorkflowRoutes(deps)
    const observations = new Observations(deps)
    const services = [] as { id: string; revisionId: string; externalKey: string }[]
    for (let i = 0; i < serviceCount; i++) {
      const saved = await callRoute(
        serviceRoutes.servicesCreate,
        f.request(`/api/organizations/${ORG_ID}/enterprise/services`, 'POST', {
          dataMode: 'demo',
          name: `합성 일별 업무 ${i + 1}`,
          purpose: '12개월 성능 부하 검증이며 고객 실측이 아닙니다.',
          ownerRole: 'admin',
          consumerScope: '합성 성능 시연',
          effectivePeriod: period,
        }),
        { organizationId: ORG_ID },
      )
      assert.equal(saved.status, 201, JSON.stringify(saved.body))
      const value = saved.body as { service: { id: string }; revision: { id: string } }
      services.push({
        id: value.service.id,
        revisionId: value.revision.id,
        externalKey: `synthetic-load-service-${i + 1}`,
      })
    }
    onProgress?.({
      phase: 'services',
      completed: services.length,
      total: serviceCount,
      elapsedMilliseconds: performance.now() - seedStart,
    })
    const sourceId = `synthetic-daily-load-${randomUUID()}`
    const collector = new IngestDecisionFacts({
      unitOfWork,
      ids: base.ids,
      hasher: base.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => at },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: ['usage', 'billing'] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('정상 typed push fixture입니다.')
        },
      },
    })
    const dates: string[] = []
    for (let date = Date.parse(period.start); date < Date.parse(period.end); date += 86400000)
      dates.push(new Date(date).toISOString())
    let cursor: string | null = null,
      storedFacts = 0
    for (const service of services) {
      const records = dates.flatMap((date, day) => {
        const usageKey = `${service.externalKey}:usage:${date.slice(0, 10)}`
        const common = {
          sourceId,
          serviceKey: service.externalKey,
          eventTime: date,
          observedAt: new Date(Date.parse(date) + 86400000).toISOString(),
          effectivePeriod: {
            start: date,
            end: new Date(Date.parse(date) + 86400000).toISOString(),
            timeZone: period.timeZone,
          },
        }
        const usage = makeDecisionFact({
          ...common,
          sourceRecordKey: usageKey,
          kind: 'usage',
          data: {
            providerKey: 'synthetic',
            modelKey: 'synthetic',
            quantity: '100',
            unit: 'request',
            inputTokens: null,
            outputTokens: null,
            cachedTokens: null,
          },
        })
        const bill = makeDecisionFact({
          ...common,
          sourceRecordKey: `${service.externalKey}:bill:${date.slice(0, 10)}`,
          kind: 'billing',
          provenanceRefs: [
            { sourceId, sourceRecordKey: usageKey, sourceRevision: usage.sourceRevision },
          ],
          data: {
            economicEventKey: `${service.externalKey}:bill:${day}`,
            usageRecordKey: usageKey,
            amount: '1000',
            currency: 'KRW',
            recognitionBasis: 'period_cost',
            chargeType: 'usage',
            estimated: false,
            paidAt: null,
          },
        })
        return [usage, bill]
      })
      // 일별 청구의 분류에는 같은 기간 usage 근거가 필요하며 500개 정상 batch 한도를 지킵니다.
      for (let offset = 0; offset < records.length; offset += 500) {
        const part = records.slice(offset, offset + 500),
          nextCursor = randomUUID()
        const result = await collector.ingestBatch(context, {
          scope,
          sourceId,
          batch: {
            format: 'ai-cost-dashboard/decision-fact-batch',
            version: 1,
            scope,
            sourceId,
            cursor,
            nextCursor,
            watermark: at,
            dataThrough: period.end,
            records: part,
            hasMore: offset + 500 < records.length,
          },
        })
        assert.equal(result.receipt.status, 'applied')
        assert.equal(result.receipt.acceptedCount, part.length)
        storedFacts += part.length
        cursor = nextCursor
      }
      await new DecisionFeedMappings({
        unitOfWork,
        hasher: base.hasher,
        ids: base.ids,
        clock: { now: () => at },
        codec: { normalizeFields: normalizeDecisionFeedMappingFields },
      }).save(context, {
        scope,
        sourceId,
        serviceKey: service.externalKey,
        commandId: randomUUID(),
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          reason: '각 합성 업무의 고유 일별 비용만 해당 native service에 연결합니다.',
          syntheticDependency: true,
          segments: [
            {
              period,
              moneyMinorUnit: '1',
              quantityMinorUnit: '1',
              recipients: [
                { serviceId: service.id, serviceRevisionId: service.revisionId, share: '1' },
              ],
            },
          ],
        },
      })
    }
    onProgress?.({
      phase: 'facts',
      completed: storedFacts,
      total: serviceCount * dates.length * 2,
      elapsedMilliseconds: performance.now() - seedStart,
    })
    const selected = [] as {
      caseId: string
      caseRevisionId: string
      evaluationRunId: string
      fingerprint: string
      decisionRecordId: string
    }[]
    for (const service of services) {
      let stageStart = performance.now(),
        stageQueries = queryCounter.total
      const endStage = (stage: string) => {
        onProgress?.({
          phase: 'evaluation_stage',
          stage,
          completed: selected.length + 1,
          total: serviceCount,
          elapsedMilliseconds: performance.now() - seedStart,
          stageMilliseconds: performance.now() - stageStart,
          executedSqlCount: queryCounter.total - stageQueries,
        })
        stageStart = performance.now()
        stageQueries = queryCounter.total
      }
      onProgress?.({
        phase: 'evaluation_stage',
        stage: 'case_create:start',
        completed: selected.length,
        total: serviceCount,
        elapsedMilliseconds: performance.now() - seedStart,
        executedSqlCount: 0,
      })
      context.now = new Date()
      const target = {
        type: 'service' as const,
        serviceId: service.id,
        serviceRevisionId: service.revisionId,
      }
      const created = await callRoute(
        cases.casesCreate,
        f.request(`/api/organizations/${ORG_ID}/enterprise/decision-cases`, 'POST', {
          dataMode: 'demo',
          name: `일별 업무 검토 ${service.externalKey}`,
          purpose: '합성 일별 집계의 현재 접근 성능 검증',
          decisionType: 'operating_model',
          ownerRole: 'admin',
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
          baselineKey: 'base',
          candidates: [
            { key: 'base', name: '합성 현행', changeType: 'status_quo' },
            { key: 'api', name: '합성 검토안', changeType: 'api' },
          ].map((candidate) => ({
            ...candidate,
            period,
            costCoverage: 'unknown',
            missingCostFields: [],
            qualityRatio: null,
            outcome: { status: 'unknown', reasonCode: 'SYNTHETIC_PLANNING' },
            assumptions: [
              { field: 'daily_feed', statement: '성능 시연이며 실제 고객·승인·성과가 아닙니다.' },
            ],
            evidence: [],
            components: [{ target, execution: null, period, humanMinutes: null, costLines: [] }],
          })),
        }),
        { organizationId: ORG_ID },
      )
      assert.equal(created.status, 201, JSON.stringify(created.body))
      endStage('case_create')
      const view = created.body as DecisionCaseViewDto,
        params = { organizationId: ORG_ID, caseId: view.decisionCase.id }
      const frozen = await callRoute(
        automatic.decisionWorkflowAutomaticFreeze,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/decision-cases/${params.caseId}/evaluations/workflow/automatic`,
          'POST',
          { dataMode: 'demo', expectedCaseRevisionId: view.revision.id },
        ),
        params,
      )
      assert.equal(frozen.status, 201, JSON.stringify(frozen.body))
      endStage('automatic_freeze')
      const evaluation = frozen.body as StoredDecisionWorkflowEvaluation
      context.now = new Date()
      const decision = await decisions.record(context, {
        scope,
        caseId: params.caseId,
        expectedCaseRevisionId: view.revision.id,
        logicalCommandId: randomUUID(),
        evaluationRunId: evaluation.id,
        expectedCurrentDecisionRecordId: null,
        selectionType: 'select',
        selectedAlternativeRevisionId: view.revision.baselineAlternativeRevisionId,
        reason: '합성 성능 시험의 고정 현행안 선택이며 승인·지급이 아닙니다.',
        conditions: [],
      })
      endStage('selection')
      const condition = await observations.revise(context, {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_condition',
          serviceId: service.id,
          targetRevisionId: service.revisionId,
          condition: { kind: 'deadline', dueAt: new Date(now.getTime() - 1000).toISOString() },
        },
      })
      endStage('review_condition')
      await observations.revise(context, {
        scope,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields: {
          recordKind: 'review_signal',
          serviceId: service.id,
          conditionRevisionId: condition.revision.id,
          targetRevisionId: service.revisionId,
          causeKey: 'synthetic-daily-load',
          state: 'open',
          newEvaluationRunId: evaluation.id,
          syntheticDependency: true,
        },
      })
      endStage('review_signal')
      selected.push({
        caseId: params.caseId,
        caseRevisionId: view.revision.id,
        evaluationRunId: evaluation.id,
        fingerprint: evaluation.document.fingerprint,
        decisionRecordId: decision.id,
      })
    }
    onProgress?.({
      phase: 'evaluations',
      completed: selected.length,
      total: serviceCount,
      elapsedMilliseconds: performance.now() - seedStart,
    })
    const workspace = createEnterpriseDecisionViewRoutes(deps),
      home = createDecisionHomeRoute(deps),
      review = createDecisionReviewViewRoute(deps)
    const followupServices = createDecisionFollowupServices(unitOfWork, followup)
    const settings = new PrepareSyntheticCompanySettings({
      unitOfWork,
      decisions,
      capabilities: deps.capabilities,
      requestNow: deps.requestNow,
      profiles: createFixedSyntheticCompanyProfiles([]),
      codec: syntheticCompanySettingsCodec,
      evidence: {
        uow: { run: (work) => unitOfWork.writeSnapshot(work) },
        hasher: deps.hasher,
        ids: deps.ids,
        clock: { now: () => new Date().toISOString() },
      },
    })
    const followupRoute = createDecisionFollowupViewRoute({
      settings,
      ...deps,
      comparisons: followupServices.comparisons,
      attributions: followupServices.attributions,
    })
    const analysis = createDecisionAnalysisJobRoutes(deps)
    const read = (screen: DecisionViewLoadScreen, index = 0, cursor?: string) => {
      const item = selected[index % selected.length]!,
        params = { organizationId: ORG_ID, caseId: item.caseId },
        path = `/api/organizations/${ORG_ID}/enterprise/views`
      if (screen === 'D01')
        return callRoute(
          home,
          f.request(
            `${path}/decision-home?dataMode=demo&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
          ),
          { organizationId: ORG_ID },
        )
      if (screen === 'D02')
        return callRoute(
          workspace.decisionWorkspaceRead,
          f.request(
            `${path}/decision-cases/${item.caseId}?dataMode=demo&evaluationRunId=${item.evaluationRunId}`,
          ),
          params,
        )
      if (screen === 'D03')
        return callRoute(
          review,
          f.request(
            `${path}/decision-cases/${item.caseId}/review?dataMode=demo&evaluationRunId=${item.evaluationRunId}&fingerprint=${item.fingerprint}`,
          ),
          params,
        )
      return callRoute(
        followupRoute,
        f.request(
          `${path}/decision-cases/${item.caseId}/follow-up?dataMode=demo&decisionRecordId=${item.decisionRecordId}`,
        ),
        params,
      )
    }
    return {
      f,
      deps,
      unitOfWork,
      selected,
      services,
      sourceId,
      queryCounter,
      analysis,
      read,
      scope,
      metadata: {
        services: serviceCount,
        months: 12,
        days: dates.length,
        dailyAggregates: storedFacts / 2,
        sourceFacts: storedFacts,
        sourceKind: 'synthetic_fixture',
        dataMode: 'demo',
        actualCustomer: false,
        executionComparisons: 0,
      },
      close: () => f.database.close(),
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
