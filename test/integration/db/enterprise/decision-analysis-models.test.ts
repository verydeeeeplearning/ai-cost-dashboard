import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import { ResolveDecisionAnalysisJob } from '@/application/enterprise/use-cases/resolve-decision-analysis-job'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import {
  decisionAnalysisFixedInputSchema,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import {
  EnterpriseOperations,
  recordOperatingAudit,
} from '@/application/enterprise/use-cases/enterprise-operations'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { decisionAnalysisModelManifest } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import {
  decisionAnalysisModelHash,
  parseDecisionAnalysisModel,
} from '@/infrastructure/persistence/decision-analysis-model-schema'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'

describe('저장 업무·운영 원천과 공개 snapshot의 고정 G05 SQL 경로', () => {
  let f: Awaited<ReturnType<typeof createDecisionPlanningBrowserFixture>>,
    jobs: DecisionAnalysisJobs,
    completed: DecisionAnalysisJobView
  const parameters = {
    axis: 'monthly_demand' as const,
    values: ['50000', '100000', '200000'],
    searchResolution: '1',
  }
  beforeAll(async () => {
    f = await createDecisionPlanningBrowserFixture()
    const resolver = new ResolveDecisionAnalysisJob({
      decisions: f.decisions,
      costGraphs: new HydrateDecisionCostGraphs({
        unitOfWork: f.unitOfWork,
        hasher: f.deps.hasher,
        workflowReader: f.decisions,
      }),
      sensitivity: f.hydrator,
    })
    jobs = new DecisionAnalysisJobs({
      unitOfWork: f.unitOfWork,
      resolver,
      executor: resolver,
      codec: {
        parseInput: (raw) => decisionAnalysisFixedInputSchema.parse(raw),
        parseResult: parseDecisionAnalysisJobResult,
      },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
  }, 60000)
  afterAll(async () => {
    if (f) await f.close()
  })
  it('public USD 단가만 한 번 환산하고 실제 sensitivity job 결과와 receipt를 저장한다', async () => {
    const model = f.model
    expect(model.model.segments[0]!.alternatives.map((a) => a.id)).toEqual(
      model.policy.alternativeIds,
    )
    expect(model.model.segments[0]!.alternatives.at(-1)).toMatchObject({
      operating: null,
      fixedCash: null,
      capacity: 'unknown',
    })
    expect(model.model.template).toMatchObject({
      sourceCurrency: 'KRW',
      reportCurrency: 'KRW',
      exchangeRate: '1',
    })
    expect(
      model.model.segments[0]!.alternatives[0]!.operating!.humanPricePerMinute.amount.toString(),
    ).toBe('400')
    expect(model.publicConversion).toMatchObject({
      quotedCurrency: 'USD',
      reportCurrency: 'KRW',
      appliedTo: 'token_prices_only',
      applicationCount: 1,
      roundingPolicy: 'decimal12_half_even',
    })
    expect(model.publicSources.some((s) => s.licenseName === 'CC BY 4.0')).toBe(true)
    const queued = await jobs.enqueue(f.context, {
      scope: f.bootstrap.scope,
      commandId: randomUUID(),
      caseId: model.selection.caseId,
      expectedCaseRevisionId: model.selection.caseRevisionId,
      evaluationRunId: model.selection.evaluationRunId,
      evaluationFingerprint: model.evaluationFingerprint,
      analysisKind: 'sensitivity',
      parameters,
    })
    completed = await jobs.run(f.context, f.bootstrap.scope, queued.job.jobId, randomUUID())
    expect(completed.state).toBe('completed')
    expect(completed.input.sourceManifestHash).toBe(model.sourceManifestHash)
    const result = completed.result
    if (!result || result.output.analysisKind !== 'sensitivity')
      throw new Error('실제 G05 결과가 없습니다.')
    const point = result.output.document.result.points.find(
      (p) => p.value === '100000' && p.kind === 'scenario',
    )!
    expect(point.alternatives.map((a) => a.cost.status)).toEqual([
      'calculated',
      'calculated',
      'unknown',
    ])
    expect(result.output.document.result.selectionRecommended).toBe(false)
    expect(result.output.document.result.costScope).toBe('direct_only')
    const receipt = await f.f.database.client.query<{ count: string }>(
      'select count(*)::text as count from enterprise_analysis_job_results',
    )
    expect(receipt.rows[0]!.count).toBe('1')
  }, 60000)
  it('운영 원천 정정 뒤에도 이전 모델·결과는 불변이고 조회·멱등재전송은 쓰지 않는다', async () => {
    const rehash = (input: DecisionAnalysisModel) => {
      const { payloadHash, ...body } = input
      void payloadHash
      const payload = {
        ...body,
        sourceManifestHash: decisionAnalysisModelHash(decisionAnalysisModelManifest(input)),
      }
      return { ...payload, payloadHash: decisionAnalysisModelHash(payload) }
    }
    const forged = rehash({
      ...f.model,
      model: {
        ...f.model.model,
        segments: f.model.model.segments.map((segment) => ({
          ...segment,
          alternatives: segment.alternatives.map((a, index) =>
            index === 0 && a.operating
              ? {
                  ...a,
                  operating: {
                    ...a.operating,
                    humanPricePerMinute: Money.of(Decimal.parse('401'), 'KRW'),
                  },
                }
              : a,
          ),
        })),
      },
    })
    expect(parseDecisionAnalysisModel(forged).sourceManifestHash).toBe(forged.sourceManifestHash)
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        f.hydrator.requireFixedAccess(f.context, forged, tx, 'read'),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const otherPeriod = { ...f.model.policy.period, end: '2026-12-01T00:00:00Z' }
    const changedPolicy = { ...f.model.policy, period: otherPeriod }
    const periodPolicy = {
      ...changedPolicy,
      contentHash: decisionAnalysisModelHash(
        Object.fromEntries(Object.entries(changedPolicy).filter(([key]) => key !== 'contentHash')),
      ),
    }
    const wrongPeriod = rehash({
      ...f.model,
      policy: periodPolicy,
      model: {
        ...f.model.model,
        template: {
          ...f.model.model.template,
          demand: { ...f.model.model.template.demand, period: otherPeriod },
        },
        segments: f.model.model.segments.map((segment) => ({
          ...segment,
          alternatives: segment.alternatives.map((a) => ({
            ...a,
            operating: a.operating
              ? {
                  ...a.operating,
                  assumptions: {
                    ...a.operating.assumptions,
                    demand: { ...a.operating.assumptions.demand, period: otherPeriod },
                  },
                }
              : null,
            fixedCash: a.fixedCash ? { ...a.fixedCash, reviewPeriod: otherPeriod } : null,
          })),
        })),
      },
    })
    expect(parseDecisionAnalysisModel(wrongPeriod).sourceManifestHash).toBe(
      wrongPeriod.sourceManifestHash,
    )
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        f.hydrator.requireFixedAccess(f.context, wrongPeriod, tx, 'read'),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      f.hydrator.readFixed(f.context, {
        ...f.bootstrap,
        scope: { ...f.bootstrap.scope, dataMode: 'customer' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const previous = f.planning.operatingModels[0]!.revision
    if (previous.kind !== 'operating_model') throw new Error('운영 모델이 없습니다.')
    const operations = new EnterpriseOperations({
      ...f.deps,
      unitOfWork: new DrizzleEnterpriseOperatingUnitOfWork(f.f.database.db, f.clock.now),
      audit: recordOperatingAudit,
    })
    await operations.save(f.context, {
      scope: f.bootstrap.scope,
      recordId: previous.entityId,
      expectedRevisionId: previous.id,
      expectedGeneration: 1,
      fields: {
        kind: 'operating_model',
        name: '정정한 합성 운영',
        serviceId: previous.serviceId,
        serviceRevisionId: previous.serviceRevisionId,
        evidenceRefs: previous.evidenceRefs,
        model: previous.model,
        assisted: { ...previous.assisted, operationsMinutes: '200' },
        laborDatasetRevisionId: previous.laborDatasetRevisionId,
        pricing: previous.pricing,
      },
    })
    const count = () =>
      f.f.database.client.query<{ count: string }>(
        'select ((select count(*) from audit_events)+(select count(*) from enterprise_workflow_revisions)+(select count(*) from enterprise_analysis_models)+(select count(*) from enterprise_analysis_job_results))::text as count',
      )
    const before = await count()
    expect((await f.hydrator.readFixed(f.context, f.bootstrap))!.payloadHash).toBe(
      f.model.payloadHash,
    )
    expect(await jobs.read(f.context, f.bootstrap.scope, completed.jobId)).toEqual(completed)
    await f.unitOfWork.writeSnapshot((tx) =>
      f.hydrator.authorizeReplay(f.context, f.model.selection, tx),
    )
    expect(await count()).toEqual(before)
    await expect(
      f.hydrator.fix(f.context, { ...f.model.selection, caseRevisionId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    await expect(
      f.f.database.client.query(
        'update enterprise_analysis_models set payload_hash=$1 where id=$2',
        ['a'.repeat(64), f.model.id],
      ),
    ).rejects.toThrow()
  }, 60000)
  it('공개 process만 회수하면 기존 결과 읽기는 유지하고 새 실행은 거부한다', async () => {
    const plan = preparePublishedPublicEconomicSources().find(
        (p) => p.revisionId === 'gemini-api-2026-10-11',
      )!,
      source = f.planning.publicSources.find((p) => p.revisionId === plan.revisionId)!
    const deps = {
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }
    await new ReviewEnterpriseSourceRights(deps).execute(
      f.context.actor,
      { scope: 'public' },
      source.source.source.id,
      { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
      { revisionId: source.rights.id, generation: 1 },
    )
    expect((await f.hydrator.readFixed(f.context, f.bootstrap))!.sourceManifestHash).toBe(
      f.model.sourceManifestHash,
    )
    expect(await jobs.read(f.context, f.bootstrap.scope, completed.jobId)).toEqual(completed)
    await expect(f.hydrator.readFixed(f.context, f.bootstrap, 'process')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(
      f.hydrator.execute(f.context, { ...f.bootstrap, parameters }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  }, 60000)
})
