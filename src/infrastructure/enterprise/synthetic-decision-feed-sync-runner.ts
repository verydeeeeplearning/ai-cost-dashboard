import 'server-only'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionFeedSyncRunner } from '@/application/enterprise/ports/decision-feed-sync-runs'
import { SyncDecisionFactFeeds } from '@/application/enterprise/use-cases/sync-decision-fact-feeds'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFeedSyncRun } from '@/domain/enterprise/decision-feed-sync-run'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import { SYNTHETIC_COMPANY_PIPELINE_SLOT } from '@/application/enterprise/ports/synthetic-company-registry'
import {
  createSyntheticDecisionFeeds,
  SYNTHETIC_DECISION_GENERATOR_VERSION,
  SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
} from './synthetic-decision-fact-feed'

export class SyntheticDecisionFeedSyncRunner implements DecisionFeedSyncRunner {
  readonly configuration = Object.freeze({
    generatorVersion: SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
    policyVersion: 'synthetic-monthly-feed/1',
    minimumThrough: '2026-04-01T00:00:00.000Z',
    maximumThrough: '2027-04-30T00:00:00.000Z',
    intervalMs: 60000,
  })
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly ids: IdGenerator
      readonly hasher: Hasher
      readonly sourceArrival?: {
        readonly unitOfWork: EnterpriseObservationUnitOfWork
        readonly consume: (
          context: RequestContext,
          scope: EnterpriseScope,
          transaction: ObservationTransactionalPorts,
        ) => Promise<void>
      }
    },
  ) {}
  private async scheduler(
    scope: EnterpriseScope,
    through: string,
    generatorVersion:
      | typeof SYNTHETIC_DECISION_GENERATOR_VERSION
      | typeof SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION = this.configuration.generatorVersion,
    context?: RequestContext,
  ) {
    if (scope.dataMode !== 'demo') throw new PlatformError('VALIDATION_BLOCKED')
    const clock = { now: () => through }
    const company = await createSyntheticDecisionFeeds({
      scope,
      seed: 'server-decision-demo/1',
      profile: 'integrated',
      clock,
      publicReader: { readFixed: async () => null },
      publicRequests: [],
      generatorVersion,
    })
    const arrival = this.deps.sourceArrival
    const unitOfWork: EnterpriseUnitOfWork =
      arrival && context
        ? {
            readSnapshot: (work) => arrival.unitOfWork.readSnapshot((tx) => work(tx)),
            run: (work) => arrival.unitOfWork.run((tx) => work(tx)),
            writeSnapshot: (work) =>
              arrival.unitOfWork.writeSnapshot(async (tx) => {
                await tx.currentAccess.requireWriteAccess({
                  actor: context.actor,
                  organizationId: scope.organizationId,
                  action: 'enterprise.write',
                })
                if (!tx.syntheticCompanyRegistry)
                  throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
                await tx.syntheticCompanyRegistry.lock(scope, SYNTHETIC_COMPANY_PIPELINE_SLOT)
                const result = await work(tx)
                if (
                  result &&
                  typeof result === 'object' &&
                  'receipt' in result &&
                  result.receipt &&
                  typeof result.receipt === 'object' &&
                  'status' in result.receipt &&
                  result.receipt.status === 'applied'
                )
                  await arrival.consume(context, scope, tx)
                return result
              }),
          }
        : this.deps.unitOfWork
    const registrations = await Promise.all(
      company.feeds.map(async (feed) => ({
        feed,
        source: (await feed.describe(scope)).source,
        policy: {
          version: this.configuration.policyVersion,
          intervalMs: this.configuration.intervalMs,
          maxDataLagMs: 35 * 86400000,
          batchSize: 500,
        },
      })),
    )
    return {
      registrations,
      scheduler: new SyncDecisionFactFeeds({
        ...this.deps,
        unitOfWork,
        scope,
        registrations,
        clock,
        codec: { parse: parseDecisionFact },
        delay: {
          wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
        },
      }),
    }
  }
  async run(context: RequestContext, run: DecisionFeedSyncRun) {
    if (
      ![
        SYNTHETIC_DECISION_GENERATOR_VERSION,
        SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
      ].includes(run.generatorVersion) ||
      run.policyVersion !== this.configuration.policyVersion
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const scope = { organizationId: run.organizationId, dataMode: run.dataMode }
    const { scheduler, registrations } = await this.scheduler(
      scope,
      run.through,
      run.generatorVersion as
        | typeof SYNTHETIC_DECISION_GENERATOR_VERSION
        | typeof SYNTHETIC_DECISION_COVERAGE_GENERATOR_VERSION,
      context,
    )
    return scheduler.sync(context, {
      scope,
      maxBatches: 8,
      ...(run.retryFailed
        ? { retryFailedSourceIds: registrations.map(({ source }) => source.id) }
        : {}),
    })
  }
  async read(context: RequestContext, scope: EnterpriseScope, through: string) {
    return (await this.scheduler(scope, through)).scheduler.read(context, scope)
  }
}
