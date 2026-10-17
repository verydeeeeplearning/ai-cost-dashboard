import 'server-only'
import {
  SyncSyntheticCompanyExecution,
  type SyntheticCompanyExecutionDependencies,
} from '@/application/enterprise/use-cases/sync-synthetic-company-execution'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import {
  createSyntheticDecisionFeeds,
  SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
} from './synthetic-decision-fact-feed'
import { createSyntheticCompanyComparisonSources } from './synthetic-company-comparison-sources'
import {
  AutomaticDecisionWorkflow,
  type AutomaticDecisionWorkflowDependencies,
} from '@/application/enterprise/use-cases/automatic-decision-workflow'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  decisionFactDataReferences,
  requireDecisionFactCollectionPermissions,
} from '@/application/enterprise/decision-fact-access'
import {
  createSyntheticCompanyObservationFeed,
  syntheticCompanyObservationSourceId,
} from './synthetic-company-observation-feed'

/** 서버 합성 feed만 정상 ingestion 명령으로 갱신합니다. 모든 쓰기는 부모 transaction에 남습니다. */
export function createSyntheticCompanyExecutionProducer(
  d: Omit<SyntheticCompanyExecutionDependencies, 'comparisonSources' | 'refreshSource'> &
    ObservationDependencies &
    Pick<AutomaticDecisionWorkflowDependencies, 'createDefaultScenario' | 'publicObservations'>,
) {
  return new SyncSyntheticCompanyExecution({
    ...d,
    comparisonSources: createSyntheticCompanyComparisonSources(d),
    ...(d.createDefaultScenario
      ? {
          evaluateArrival: async (c, input, tx) => {
            const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
            const fixed = await tx.evaluations.getWorkflowById(scope, input.evaluationRunId)
            if (!fixed || fixed.document.fingerprint !== input.evaluationFingerprint)
              throw new PlatformError('FINGERPRINT_CHANGED')
            const revision = await tx.cases.getRevision(scope, fixed.caseRevisionId),
              head = await tx.cases.getById(scope, input.caseId)
            if (!revision || head?.currentRevisionId !== revision.id)
              throw new PlatformError('STALE_REVISION')
            const target = revision.targets.length === 1 ? revision.targets[0] : null
            if (target?.type !== 'service' || !['cash', 'period_cost'].includes(revision.costBasis))
              return
            const actual = await new ReadDecisionServiceInputs(d).execute(
              c,
              {
                scope,
                serviceId: target.serviceId,
                period: revision.period,
                periodBasis: revision.costBasis === 'cash' ? 'cash' : 'service',
              },
              tx,
            )
            if (
              !actual.entries.some(
                (e) => e.state === 'current' && e.fact && e.fact.kind === 'billing',
              )
            )
              return
            const refs = fixed.document.result.inputManifest.tcaInputs
              .filter((r) => r.alternativeRevisionId !== revision.baselineAlternativeRevisionId)
              .map(({ alternativeRevisionId, runId, fingerprint }) => ({
                alternativeRevisionId,
                runId,
                fingerprint,
              }))
            const logicalCommandId = `source-arrival:${await d.hasher.sha256Hex(canonicalJson({ caseRevisionId: revision.id, sourceManifestHash: actual.inputManifestHash, tcaEvaluations: refs }))}`
            await new AutomaticDecisionWorkflow(d).execute(
              c,
              {
                scope,
                caseId: input.caseId,
                expectedCaseRevisionId: revision.id,
                logicalCommandId,
                tcaEvaluations: refs,
              },
              { now: () => c.now.toISOString() },
              tx,
            )
          },
        }
      : {}),
    refreshSource: async (c, settings, tx) => {
      const pin = settings.settings,
        binding = pin.profile.feedBinding
      if (!binding) return 'received_facts_only'
      const scope = { organizationId: pin.organizationId, dataMode: pin.dataMode },
        clock = { now: () => c.now.toISOString() }
      const company = await createSyntheticDecisionFeeds({
        scope,
        seed: 'server-decision-demo/1',
        profile: 'integrated',
        clock,
        publicReader: { readFixed: async () => null },
        publicRequests: [],
        generatorVersion: SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
      })
      const matches = []
      const observationPin = {
        serviceId: pin.profile.serviceId,
        period: pin.profile.commercial.period,
      }
      if (binding.sourceId === syntheticCompanyObservationSourceId(scope, observationPin))
        matches.push(await createSyntheticCompanyObservationFeed(scope, clock, observationPin))
      for (const feed of company.feeds)
        if ((await feed.describe(scope)).source.id === binding.sourceId) matches.push(feed)
      // 별도로 고정한 합성 시연 feed는 이미 저장된 fact만 소비합니다.
      if (!matches.length) return 'received_facts_only'
      if (matches.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const descriptor = await matches[0]!.describe(scope)
      // 원천의 전체 cursor는 비용 외 계약·매출 자료도 포함합니다. 일부 kind만 수집해 cursor를 넘기지 않습니다.
      try {
        const actor = await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.write',
          references: decisionFactDataReferences(scope, descriptor.source.factKinds),
        })
        requireDecisionFactCollectionPermissions(actor, scope, descriptor.source.factKinds)
      } catch (error) {
        if (error instanceof PlatformError && error.code === 'FORBIDDEN')
          return 'received_facts_only'
        throw error
      }
      const ingest = new IngestDecisionFacts({
        unitOfWork: {
          readSnapshot: async (work) => work(tx),
          writeSnapshot: async (work) => work(tx),
          run: async (work) => work(tx),
        },
        feed: matches[0]!,
        clock,
        ids: d.ids,
        hasher: d.hasher,
        codec: { parse: parseDecisionFact },
        delay: {
          wait: async () => {
            throw new PlatformError('VALIDATION_BLOCKED')
          },
        },
      })
      for (let batch = 0; batch < 8; batch++) {
        const result = await ingest.syncOnce(c, {
          scope,
          sourceId: binding.sourceId,
          through: clock.now(),
          limit: 500,
        })
        if (result.receipt.status !== 'applied')
          throw new PlatformError(
            'VALIDATION_BLOCKED',
            result.receipt.rejectionCode ?? 'SYNTHETIC_FEED_REJECTED',
          )
        if (!result.receipt.hasMore) return 'source_refreshed'
      }
      throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_FEED_BATCH_LIMIT')
    },
  })
}
