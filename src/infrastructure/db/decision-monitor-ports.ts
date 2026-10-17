import 'server-only'
import type { PlatformDatabase } from './repositories/platform-database'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionFollowupWritePorts } from '@/application/enterprise/ports/decision-followup-comparisons'
import type { DecisionMonitorRegistrationTransaction } from '@/application/enterprise/ports/decision-monitor-registration'
import { ManageDecisionFollowupComparison } from '@/application/enterprise/use-cases/manage-decision-followup-comparison'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import { ConsumeDecisionMonitorSamples } from '@/application/enterprise/use-cases/consume-decision-monitor-samples'
import { DrizzleDecisionMonitorStore } from './repositories/decision-monitor-store'
import { createDecisionFollowupMonitorConsumer } from '@/infrastructure/enterprise/decision-followup-monitor-consumer'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
export function createDecisionMonitorPorts(
  db: PlatformDatabase,
  tx: ObservationTransactionalPorts,
  deps: { hasher: Hasher; ids: IdGenerator; capabilities: EnterpriseCapabilities },
): {
  registration: DecisionMonitorRegistrationTransaction
  sampleConsumer: NonNullable<DecisionFollowupWritePorts['sampleConsumer']>
} {
  const signals = new ManageDecisionWorkSignals(deps)
  const consumer = new ConsumeDecisionMonitorSamples({
    capabilities: deps.capabilities,
    unitOfWork: {
      writeSnapshot: async () => {
        throw new PlatformError('INTEGRITY_VIOLATION')
      },
    },
  })
  return {
    registration: {
      requireRegistered: async (c, s) => {
        const store = new DrizzleDecisionMonitorStore(db, c, tx, signals),
          current = await store.readMonitor(s, s.id)
        if (!current || canonicalJson(current) !== canonicalJson(s))
          throw new PlatformError('NOT_FOUND')
        await store.requireCurrentProcessing(c, s, s.id)
      },
      requireCurrentAccess: async (c, scope) => {
        await tx.currentAccess.requireWriteAccess({
          actor: c.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.write',
        })
      },
      register: (c, s) => new DrizzleDecisionMonitorStore(db, c, tx, signals).register(c, s),
    },
    sampleConsumer: {
      observe: async (c, samples) => {
        if (!samples.length) return
        if (!tx.followupComparisons) throw new PlatformError('INTEGRITY_VIOLATION')
        const scope = { organizationId: samples[0]!.organizationId, dataMode: samples[0]!.dataMode }
        const store = new DrizzleDecisionMonitorStore(db, c, tx, signals)
        const reader = new ManageDecisionFollowupComparison({
          hasher: deps.hasher,
          ids: deps.ids,
          writerEnabled: false,
          unitOfWork: {
            readSnapshot: (work) => work(tx.followupComparisons!),
            writeSnapshot: async () => {
              throw new PlatformError('INTEGRITY_VIOLATION')
            },
          },
        })
        await createDecisionFollowupMonitorConsumer({
          scope,
          consumer,
          monitorTransaction: store,
          selector: store,
          followupReader: reader,
          followupTransaction: tx.followupComparisons,
        }).observe(c, samples)
      },
    },
  }
}
