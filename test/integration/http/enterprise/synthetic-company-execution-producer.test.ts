import type { SyncSyntheticCompanyResult } from '@/application/enterprise/dtos/synthetic-company-sync'
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { SyncSyntheticCompanyExecution } from '@/application/enterprise/use-cases/sync-synthetic-company-execution'
import { createDecisionFollowupSqlFixture } from '../../../support/decision-followup-sql'
import { makeDecisionFact } from '../../../support/decision-facts'
import { callRoute } from '../../../support/http'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { createSyntheticCompanySettingsRoutes } from '@/infrastructure/http/routes/enterprise-synthetic-company-settings-api'
import { createFixedSyntheticCompanyProfiles } from '@/infrastructure/enterprise/fixed-synthetic-company-profiles'
import {
  SYNTHETIC_COMPANY_PROFILE_KEY,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '@/application/enterprise/dtos/synthetic-company-settings'
import { createSyntheticCompanyTemplateProfile } from '@/infrastructure/enterprise/synthetic-company-template-profile'
import {
  createSyntheticDecisionFeeds,
  SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
} from '@/infrastructure/enterprise/synthetic-decision-fact-feed'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { createSyntheticCompanyExecutionProducer } from '@/infrastructure/enterprise/synthetic-company-execution-producer'
import { syntheticCompanySettingsCodec } from '@/infrastructure/persistence/synthetic-company-settings-schema'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionFollowup } from '@/application/enterprise/use-cases/read-decision-followup'
import { PrepareSyntheticCompanySettings } from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'

it('합성 실행 fact를 정상 plan·관측·coverage·비교로 소비하고 반복 자료는 재사용합니다', async () => {
  const fixture = await createDecisionFollowupSqlFixture({ monitorSamplesEnabled: true })
  try {
    const { f, unitOfWork, deps, measurements } = fixture,
      c = f.getContext(),
      scope = f.scope
    if (f.fact.kind !== 'execution') throw new Error('실행 fact가 필요합니다.')
    const fact = makeDecisionFact({
      ...scope,
      sourceId: f.sourceId,
      sourceRecordKey: 'company-rollout',
      sourceRevision: '1',
      serviceKey: 'customer-support',
      kind: 'execution',
      eventTime: f.actualAppliedAt,
      observedAt: c.now.toISOString(),
      effectivePeriod: f.period,
      data: {
        executionKey: 'synthetic-cs-rollout',
        decisionExternalKey: 'synthetic-cs-configuration-review',
        configurationKey: 'synthetic-api-small',
        state: 'applied',
        appliedAt: f.actualAppliedAt,
        coverage: '0.6',
      },
    })
    const ingest = new IngestDecisionFacts({
      unitOfWork,
      hasher: deps.hasher,
      ids: { next: randomUUID },
      clock: { now: () => c.now.toISOString() },
      codec: { parse: parseDecisionFact },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: f.sourceId, connectionId: f.sourceId, factKinds: ['execution'] },
          connection: {
            id: f.sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('고정 push 자료입니다.')
        },
      },
    })
    const checkpoint = await unitOfWork.readSnapshot((tx) =>
      tx.facts!.getCheckpoint(scope, f.sourceId),
    )
    await ingest.ingestBatch(c, {
      scope,
      sourceId: f.sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId: f.sourceId,
        cursor: checkpoint?.cursor ?? null,
        nextCursor: 'company-rollout:1',
        watermark: fact.observedAt,
        dataThrough: f.actualAppliedAt,
        records: [fact],
        hasMore: false,
      },
    })
    const selection = {
      ...scope,
      caseId: f.caseId,
      decisionRecordId: f.decision.id,
      evaluationRunId: f.evaluationRunId,
      evaluationFingerprint: f.evaluation.document.fingerprint,
      alternativeRevisionId: f.decision.selectedAlternativeRevisionId!,
      profileKey: LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
    }
    const profile = {
      key: selection.profileKey,
      version: '1',
      serviceId: f.serviceId,
      usagePlan: {
        policyVersion: 'synthetic-company-usage-plan/1' as const,
        declaredAt: '2026-03-01T00:00:00.000Z',
        currency: f.caseRevision.currency as 'USD' | 'KRW',
        monthlyAmount: f.caseRevision.currency === 'USD' ? '1200' : '1500000',
        partialScope: 'model_api_usage_only' as const,
      },
      monitors: [],
      coverage: {
        populationId: measurements.populationId,
        cohortId: 'company-execution-cohort',
        definitionRevisionIds: [measurements.definition.id],
        targetCount: '100',
        unit: 'configuration',
      },
      commercial: {
        definitionRevisionId: measurements.definition.id,
        period: f.period,
        unit: 'effective_completion' as const,
      },
      feedBinding: {
        sourceId: f.sourceId,
        serviceKey: 'customer-support' as const,
        mappingRevisionId: randomUUID(),
        mappingHash: 'a'.repeat(64),
        serviceRevisionId:
          f.caseRevision.targets[0]!.type === 'service'
            ? f.caseRevision.targets[0]!.serviceRevisionId
            : randomUUID(),
        executionKey: 'synthetic-cs-rollout' as const,
        decisionExternalKey: 'synthetic-cs-configuration-review' as const,
        configurationKey: 'synthetic-api-small' as const,
      },
    }
    const companyDeps = {
      ...deps,
      unitOfWork,
      capabilities: enterpriseCapabilities({
        ...deps.capabilities,
        services: true,
        tca: true,
        decision_evaluations: true,
      }),
      profiles: createFixedSyntheticCompanyProfiles([{ selection, profile }]),
      decisions: f.decisions,
      evidence: {
        uow: { run: unitOfWork.writeSnapshot.bind(unitOfWork) },
        clock: { now: () => c.now.toISOString() },
        ids: { next: randomUUID },
        hasher: deps.hasher,
      },
    }
    const routes = createSyntheticCompanySettingsRoutes(companyDeps)
    const rollback = new Error('정상 producer rollback fixture')
    try {
      await unitOfWork.writeSnapshot(async (tx) => {
        await createSyntheticCompanyExecutionProducer({
          ...companyDeps,
          codec: syntheticCompanySettingsCodec,
        }).sync(c, selection, tx)
        throw rollback
      })
    } catch (error) {
      if (error !== rollback) throw error
    }
    const { organizationId, ...body } = selection,
      params = { organizationId },
      path = `/api/organizations/${organizationId}/enterprise/synthetic-company-settings/sync`
    expect(
      (
        await callRoute(
          routes.prepare,
          f.f.request(path.replace(/\/sync$/, '/prepare'), 'POST', body, randomUUID()),
          params,
        )
      ).status,
    ).toBe(201)
    const counts = async () =>
      (
        await f.f.database.client.query(
          'select (select count(*) from enterprise_evidence_sources)::int as sources, (select count(*) from enterprise_evidence_capture_revisions)::int as captures, (select count(*) from enterprise_decision_application_coverages)::int as coverages, (select count(*) from enterprise_decision_followup_comparisons)::int as comparisons, (select count(*) from audit_events)::int as audits',
        )
      ).rows[0]
    const beforeDenied = await counts()
    const denyRoutes = createSyntheticCompanySettingsRoutes({
      ...companyDeps,
      idempotency: {
        ...companyDeps.idempotency,
        unitOfWork: {
          run: (work) =>
            unitOfWork.run((tx) =>
              work({
                ...tx,
                followupComparisons: {
                  ...tx.followupComparisons!,
                  sources: {
                    ...tx.followupComparisons!.sources,
                    hydrate: async () => {
                      throw new PlatformError('FORBIDDEN')
                    },
                  },
                },
              }),
            ),
        },
      },
    })
    const denyKey = randomUUID()
    expect(
      (await callRoute(denyRoutes.sync, f.f.request(path, 'POST', body, denyKey), params)).status,
    ).toBe(403)
    expect(await counts()).toEqual(beforeDenied)
    expect(
      (await callRoute(denyRoutes.sync, f.f.request(path, 'POST', body, denyKey), params)).status,
    ).toBe(403)
    expect(await counts()).toEqual(beforeDenied)
    const result = await callRoute(
      routes.sync,
      f.f.request(path, 'POST', body, randomUUID()),
      params,
    )
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    expect(result.body).toMatchObject({
      status: 'synchronized',
      sourceRefresh: 'received_facts_only',
      collectedAt: checkpoint!.updatedAt,
      syntheticDependency: true,
      executions: [{ outcome: 'partial', replayed: false }],
    })
    const data = result.body as {
      executions: {
        executionPlanId: string
        observationRevisionId: string
        coverageId: string
        comparisonId: string
      }[]
    }
    const receipt = data.executions[0]!
    expect(receipt.coverageId).toMatch(/^[0-9a-f-]{36}$/)
    expect(receipt.comparisonId).toMatch(/^[0-9a-f-]{36}$/)
    const originalHash = f.evaluation.document.fingerprint
    const stored = await unitOfWork.readSnapshot(async (tx) => ({
      plan: await tx.workflow!.getById(scope, receipt.executionPlanId),
      coverage: await tx.applicationCoverages!.coverages.getById(scope, receipt.coverageId),
      comparison: await tx.followupComparisons!.comparisons.getById(scope, receipt.comparisonId),
    }))
    expect(stored.coverage).toMatchObject({
      appliedCount: '60',
      targetCount: '100',
      executionObservationRevisionId: receipt.observationRevisionId,
    })
    expect(stored.comparison?.selection.executionObservationRevisionId).toBe(
      receipt.observationRevisionId,
    )
    expect(stored.comparison?.result.originalPlan.fingerprint).toBe(originalHash)
    expect(stored.comparison?.selection.adjustedPlanLedgerRevisionId).not.toBe(
      fixture.costs.actual.ledger.id,
    )
    expect(
      stored.comparison?.result.cost.status,
      JSON.stringify(stored.comparison?.result.cost),
    ).toBe('calculated')
    const beforeRead = await counts()
    const followup = await new ReadDecisionFollowup({
      ...companyDeps,
      ...fixture.services,
      settings: new PrepareSyntheticCompanySettings({
        ...companyDeps,
        codec: syntheticCompanySettingsCodec,
      }),
      requestNow: () => c.now,
    }).execute(c, {
      scope,
      caseId: selection.caseId,
      decisionRecordId: selection.decisionRecordId,
      comparisonId: receipt.comparisonId,
    })
    expect(followup.usagePlanBasis).toMatchObject({
      ledgerRevisionId: stored.comparison!.selection.adjustedPlanLedgerRevisionId,
      monthlyAmount: profile.usagePlan.monthlyAmount,
      declaredAt: profile.usagePlan.declaredAt,
      adoptedAt: c.now.toISOString(),
      partialScope: 'model_api_usage_only',
      syntheticDependency: true,
    })
    expect(followup.usagePlanBasis!.sourceEvidenceHash).toMatch(/^[0-9a-f]{64}$/)
    expect(await counts()).toEqual(beforeRead)
    const again = await callRoute(
      routes.sync,
      f.f.request(path, 'POST', body, randomUUID()),
      params,
    )
    expect(again.status, JSON.stringify(again.body)).toBe(200)
    expect(again.body).toMatchObject({ executions: [{ ...receipt, replayed: true }] })
    const productionDeps = {
      ...companyDeps,
      profiles: createSyntheticCompanyTemplateProfile(companyDeps),
    }
    const production = createSyntheticCompanySettingsRoutes(productionDeps)
    const oldDecision = await unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getDecisionRecord(scope, selection.decisionRecordId),
    )
    const nextSelection = await f.decisions.record(c, {
      scope,
      caseId: f.caseId,
      expectedCaseRevisionId: f.caseRevision.id,
      logicalCommandId: randomUUID(),
      evaluationRunId: f.evaluationRunId,
      expectedCurrentDecisionRecordId: selection.decisionRecordId,
      selectionType: 'select',
      selectedAlternativeRevisionId: f.caseRevision.alternativeRevisionIds[1]!,
      reason: '새 profile2의 API 운영 원천을 명시 선택합니다.',
      conditions: [],
    })
    const nextBody = {
      ...body,
      decisionRecordId: nextSelection.id,
      alternativeRevisionId: nextSelection.selectedAlternativeRevisionId!,
      profileKey: SYNTHETIC_COMPANY_PROFILE_KEY,
    }
    const beforeCustom = await counts()
    const custom = await callRoute(
      production.sync,
      f.f.request(path, 'POST', nextBody, randomUUID()),
      params,
    )
    expect(custom.status, JSON.stringify(custom.body)).toBe(409)
    expect(await counts()).toEqual(beforeCustom)
    // fixture의 명시 전환 준비입니다. 제품은 custom mapping을 자동 해제하지 않습니다.
    const mapper = new DecisionFeedMappings({
      unitOfWork,
      hasher: deps.hasher,
      ids: { next: randomUUID },
      clock: { now: () => c.now.toISOString() },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    const active = await unitOfWork.readSnapshot((tx) =>
      tx.feedMappings!.listCurrentForService(scope, f.serviceId, 65),
    )
    for (const mapping of active)
      await mapper.save(c, {
        scope,
        sourceId: mapping.sourceId,
        serviceKey: mapping.serviceKey,
        commandId: randomUUID(),
        expectedRevisionId: mapping.id,
        expectedGeneration: mapping.revisionNo,
        fields: {
          reason: 'fixture 명시 합성 원천 전환 준비',
          syntheticDependency: true,
          segments: [],
        },
      })
    const knownCompany = await createSyntheticDecisionFeeds({
      scope,
      seed: 'server-decision-demo/1',
      profile: 'integrated',
      clock: { now: () => c.now.toISOString() },
      publicReader: { readFixed: async () => null },
      publicRequests: [],
      generatorVersion: SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
    })
    const knownFeed = knownCompany.feeds[0]!,
      knownSource = (await knownFeed.describe(scope)).source.id
    const knownIngest = new IngestDecisionFacts({
      unitOfWork,
      hasher: deps.hasher,
      ids: { next: randomUUID },
      clock: { now: () => c.now.toISOString() },
      codec: { parse: parseDecisionFact },
      delay: { wait: async () => {} },
      feed: knownFeed,
    })
    expect(
      (
        await knownIngest.syncOnce(c, {
          scope,
          sourceId: knownSource,
          through: c.now.toISOString(),
          limit: 500,
        })
      ).receipt.status,
    ).toBe('applied')
    const target = f.caseRevision.targets[0]!
    if (target.type !== 'service') throw new Error('고정 service target이 필요합니다.')
    const oldKnown = await mapper.save(c, {
      scope,
      sourceId: knownSource,
      serviceKey: 'customer-support',
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        reason: '합성 상담 지원 비용 전체 연결',
        syntheticDependency: true,
        segments: [
          {
            period: f.period,
            moneyMinorUnit: '1',
            quantityMinorUnit: '1',
            recipients: [
              {
                serviceId: target.serviceId,
                serviceRevisionId: target.serviceRevisionId,
                share: '1',
              },
            ],
          },
        ],
      },
    })
    const priorRuns = await unitOfWork.readSnapshot((tx) =>
      tx.evaluations.listWorkflowByCase(scope, f.caseId, 65),
    )
    const probeRollback = new Error('프로필2 정상 경로의 rollback 검증')
    try {
      await unitOfWork.writeSnapshot(async (tx) => {
        await createSyntheticCompanyExecutionProducer({
          ...productionDeps,
          codec: syntheticCompanySettingsCodec,
        }).sync(c, { organizationId, ...nextBody }, tx)
        throw probeRollback
      })
    } catch (error) {
      if (error !== probeRollback) throw error
    }
    let commandFailure: unknown
    const actualSync = SyncSyntheticCompanyExecution.prototype.sync
    const diagnostic = vi
      .spyOn(SyncSyntheticCompanyExecution.prototype, 'sync')
      .mockImplementation(async function (this: SyncSyntheticCompanyExecution, ...args) {
        try {
          return await actualSync.apply(this, args)
        } catch (error) {
          commandFailure = error
          throw error
        }
      })
    const full = await callRoute(
      production.sync,
      f.f.request(path, 'POST', nextBody, randomUUID()),
      params,
    )
    diagnostic.mockRestore()
    if (full.status >= 500 && commandFailure) throw commandFailure
    expect(full.status, JSON.stringify(full.body)).toBe(200)
    expect(full.body).toMatchObject({
      sourceRefresh: 'source_refreshed',
      status: 'synchronized',
      executions: [{ outcome: 'applied' }],
    })
    expect(
      (full.body as SyncSyntheticCompanyResult).settings.settings.profile.measurementBinding
        ?.roleBindings,
    ).toEqual([{ sourceRoleKey: 'support-reviewer', roleId: 'operator' }])
    const newReceipt = (full.body as typeof data).executions[0]!
    const after = await unitOfWork.readSnapshot(async (tx) => ({
      comparison: await tx.followupComparisons!.comparisons.getById(scope, newReceipt.comparisonId),
      selected: await tx.evaluations.getCurrentDecisionRecord(scope, f.caseId),
      oldDecision: await tx.evaluations.getDecisionRecord(scope, selection.decisionRecordId),
      original: await tx.evaluations.getWorkflowById(scope, f.evaluationRunId),
      oldMapping: await tx.feedMappings!.getRevision(scope, oldKnown.revision.id),
      currentMapping: await tx.feedMappings!.current(scope, knownSource, 'customer-support'),
      runs: await tx.evaluations.listWorkflowByCase(scope, f.caseId, 65),
    }))
    expect(after.comparison?.result.quality).toMatchObject({
      status: 'calculated',
      planned: '0.95',
      actual: '0.93',
      denominator: '1000',
    })
    expect(
      after.comparison?.result.labor,
      JSON.stringify(after.comparison?.result.labor),
    ).toMatchObject({
      status: 'calculated',
      baseline: '12000',
      actual: '9000',
      saved: '3000',
      cashSaving: null,
    })
    expect(after.original?.document.fingerprint).toBe(originalHash)
    expect(after.selected?.id).toBe(nextSelection.id)
    expect(after.oldDecision).toEqual(oldDecision)
    expect(after.oldMapping?.payloadHash).toBe(oldKnown.revision.payloadHash)
    expect(after.currentMapping?.segments).toEqual([])
    expect(after.runs.length).toBe(priorRuns.length + 1)
  } finally {
    await fixture.close()
  }
}, 240000)
