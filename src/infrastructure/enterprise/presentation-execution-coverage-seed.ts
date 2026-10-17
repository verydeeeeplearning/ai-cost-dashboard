import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { DecisionFact, DecisionFactPayloads } from '@/domain/enterprise/decision-fact'
import type { DecisionFactBatch } from '@/application/enterprise/dtos/decision-fact-feed'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createDecisionExecutionRoutes } from '@/infrastructure/http/routes/enterprise-decision-execution-api'
import { createDecisionFollowupRoutes } from '@/infrastructure/http/routes/enterprise-decision-followup-api'
import type { createPresentationFollowupDependencies } from '@/infrastructure/db/presentation-followup-dependencies'
import {
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'
import { decisionApplicationCoverageSchema } from '@/infrastructure/persistence/decision-application-coverage-schema'
import type { seedPresentationDecision } from './presentation-decision-seed'
import type { createPresentationCoverageFeed } from './presentation-coverage-feed'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { createPresentationSeedCommands } from './presentation-seed-commands'

const executionSchema = z
  .object({
    planId: z.uuid(),
    revisionId: z.uuid(),
    generation: z.number().int().positive(),
    observations: z.array(z.object({ id: z.uuid() }).passthrough()),
  })
  .passthrough()

export async function seedPresentationExecutionCoverage(
  deps: EnterpriseDecisionApiDependencies,
  followupDeps: ReturnType<typeof createPresentationFollowupDependencies>,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  feed: ReturnType<typeof createPresentationCoverageFeed>,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly key: string
    readonly serviceKey: string
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly populationId: string
    readonly cohortId: string
    readonly period: EnterprisePeriod
    readonly decision: Awaited<ReturnType<typeof seedPresentationDecision>>
    readonly decisionRecordId: string
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const params = { organizationId: scope.organizationId, caseId: input.decision.decisionCase.id }
  const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${params.caseId}`
  const routes = createDecisionExecutionRoutes(followupDeps)
  const created = executionSchema.parse(
    await commands.send(
      routes.create,
      `${base}/execution-plans`,
      params,
      {
        dataMode: 'demo',
        decisionRecordId: input.decisionRecordId,
        evaluationFingerprint: input.decision.evaluation.document.fingerprint,
        fields: {
          ownerRole: 'admin',
          assigneeUserId: null,
          plannedStart: input.period.start,
          plannedEnd: input.period.end,
          targetDescription: '월간 업무 설정의 적용 기록과 계획·관측을 비교합니다.',
          successCriteria: ['같은 업무·기간·모집단의 비용·완료·공수를 확인합니다.'],
          rollbackCriteria: ['품질·완료·비용 범위가 맞지 않으면 재검토합니다.'],
        },
      },
      'monthly-execution-create',
      input.key,
    ),
  )
  const planParams = { ...params, planId: created.planId }
  const path = `${base}/execution-plans/${created.planId}`
  const started = executionSchema.parse(
    await commands.send(
      routes.transition,
      `${path}/transitions`,
      planParams,
      {
        dataMode: 'demo',
        expectedRevisionId: created.revisionId,
        expectedGeneration: created.generation,
        state: 'in_progress',
      },
      'monthly-execution-start',
      input.key,
    ),
  )
  const appliedAt = new Date(input.period.start).toISOString()
  const observed = executionSchema.parse(
    await commands.send(
      routes.recordObservation,
      `${path}/observations`,
      planParams,
      {
        dataMode: 'demo',
        expectedRevisionId: started.revisionId,
        expectedGeneration: started.generation,
        observation: {
          occurredAt: appliedAt,
          outcome: 'applied',
          description:
            '대상 월에 업무 설정 1개를 적용한 구성 기록입니다. 모든 요청의 완료·품질·성과를 뜻하지 않습니다.',
          correctsObservationRevisionId: null,
        },
      },
      'monthly-execution-observation',
      input.key,
    ),
  )
  const execution = executionSchema.parse(
    await commands.send(
      routes.transition,
      `${path}/transitions`,
      planParams,
      {
        dataMode: 'demo',
        expectedRevisionId: observed.revisionId,
        expectedGeneration: observed.generation,
        state: 'applied',
      },
      'monthly-execution-applied',
      input.key,
    ),
  )
  const observation = execution.observations.at(-1)
  if (!observation) throw new PlatformError('INTEGRITY_VIOLATION')
  const sourceId = `presentation-execution:${(await commands.stable('execution-source', input.key)).slice(0, 32)}`
  const body = {
    ...scope,
    schemaVersion: 1 as const,
    sourceId,
    sourceRecordKey: `plan:${execution.planId}`,
    sourceRevision: '1',
    serviceKey: input.serviceKey,
    eventTime: appliedAt,
    observedAt: new Date(input.period.end).toISOString(),
    effectivePeriod: {
      ...input.period,
      start: appliedAt,
      end: new Date(input.period.end).toISOString(),
    },
    operation: 'upsert' as const,
    supersedes: null,
    sourceKind: 'synthetic_fixture' as const,
    syntheticDependency: true,
    completeness: 'complete' as const,
    missingFields: [],
    provenanceRefs: [],
    kind: 'execution' as const,
    data: {
      executionKey: execution.planId,
      decisionExternalKey: input.decisionRecordId,
      configurationKey: input.decision.evaluation.document.fingerprint,
      state: 'applied',
      appliedAt,
      coverage: '1',
    } satisfies DecisionFactPayloads['execution'],
    payloadHash: '0'.repeat(64),
  } satisfies DecisionFact
  const fact = parseDecisionFact({ ...body, payloadHash: decisionFactHash(body) })
  const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: `${input.key}:application`,
    title: '월간 업무 설정 적용 기록',
    unit: 'configuration',
    population: input.populationId,
    boundary: canonicalJson({
      fact,
      populationId: input.populationId,
      cohortId: input.cohortId,
      appliedCount: '1',
      targetCount: '1',
      countUnit: 'configuration',
      scope: '설정 적용 기록의 가정이며 요청별 실제 채택·완료·품질·실현 절감과 구분합니다.',
    }),
    target: {
      type: 'business_service',
      entityId: input.serviceId,
      revisionId: input.serviceRevisionId,
    },
  })
  const batch: DecisionFactBatch = {
    format: 'ai-cost-dashboard/decision-fact-batch',
    version: 1,
    scope,
    sourceId,
    cursor: null,
    nextCursor: fact.payloadHash,
    watermark: fact.observedAt,
    dataThrough: fact.effectivePeriod.end,
    records: [fact],
    hasMore: false,
  }
  const ingestor = new IngestDecisionFacts({
    unitOfWork: deps.unitOfWork,
    hasher: deps.hasher,
    ids: deps.ids,
    codec: { parse: parseDecisionFact },
    clock: { now: () => (deps.requestNow?.() ?? new Date()).toISOString() },
    delay: { wait: async () => {} },
    feed: {
      adapterKind: 'synthetic',
      describe: async () => ({
        source: { id: sourceId, connectionId: sourceId, factKinds: ['execution'] },
        connection: {
          id: sourceId,
          adapterKind: 'synthetic',
          availability: 'available',
          effort: null,
        },
      }),
      readBatch: async (request) => {
        if (
          request.sourceId !== sourceId ||
          Date.parse(request.through) < Date.parse(fact.observedAt)
        )
          throw new PlatformError('NOT_FOUND')
        return {
          ...batch,
          cursor: request.cursor,
          records: request.cursor === fact.payloadHash ? [] : [fact],
        }
      },
    },
  })
  const ingestion = await ingestor.ingestBatch(
    {
      actor: await deps.currentActor.current(),
      requestId: deps.requestId(),
      now: deps.requestNow?.() ?? new Date(),
    },
    { scope, sourceId, batch },
  )
  if (ingestion.receipt.status !== 'applied' || ingestion.receipt.acceptedCount !== 1)
    throw new PlatformError('VALIDATION_BLOCKED')
  const captured = await deps.unitOfWork.readSnapshot(async (tx) => {
    if (!tx.facts) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return tx.facts.getFact(scope, sourceId, fact)
  })
  if (!captured || captured.fact.payloadHash !== fact.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const feedId = `presentation-coverage:${await commands.stable('coverage-feed', input.key)}`
  feed.publish(feedId, {
    ...scope,
    serviceId: input.serviceId,
    caseId: params.caseId,
    decisionRecordId: input.decisionRecordId,
    executionPlanRevisionId: execution.revisionId,
    executionObservationRevisionId: observation.id,
    populationId: input.populationId,
    cohortId: input.cohortId,
    actualAppliedAt: appliedAt,
    appliedCount: '1',
    targetCount: '1',
    countUnit: 'configuration',
    sourceFactRevisionId: captured.id,
    sourceFactPayloadHash: fact.payloadHash,
    sourceId,
    sourceRecordKey: fact.sourceRecordKey,
    sourceRevision: fact.sourceRevision,
    rightsSourceRevisionId: source.source.id,
    producerEventKey: `execution:${fact.payloadHash}`,
    syntheticDependency: true,
  })
  const coverage = decisionApplicationCoverageSchema.parse(
    await commands.send(
      createDecisionFollowupRoutes(followupDeps).recordCoverage,
      `${base}/application-coverages/from-feed`,
      params,
      { dataMode: 'demo', feedId },
      'monthly-coverage-record',
      input.key,
    ),
  )
  return { execution, source, fact: captured, coverage, feedId }
}
