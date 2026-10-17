import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionFollowupSample } from '@/application/enterprise/dtos/decision-followup-sample'
import type {
  DecisionFollowupReadPorts,
  DecisionFollowupWritePorts,
} from '@/application/enterprise/ports/decision-followup-comparisons'
import type { DecisionMonitorSampleTransaction } from '@/application/enterprise/ports/decision-monitor-samples'
import type { DecisionMonitorSelector } from '@/application/enterprise/ports/decision-monitor-selector'
import type { ManageDecisionFollowupComparison } from '@/application/enterprise/use-cases/manage-decision-followup-comparison'
import type { ConsumeDecisionMonitorSamples } from '@/application/enterprise/use-cases/consume-decision-monitor-samples'

/** 비교 저장의 부모 transaction과 검증한 sample reader를 연결합니다. 별도 transaction을 열지 않습니다. */
export function createDecisionFollowupMonitorConsumer(deps: {
  readonly scope: EnterpriseScope
  readonly consumer: Pick<ConsumeDecisionMonitorSamples, 'consume'>
  readonly monitorTransaction: Omit<DecisionMonitorSampleTransaction, 'readSample'>
  readonly followupReader: Pick<ManageDecisionFollowupComparison, 'readSampleInSnapshot'>
  readonly followupTransaction: DecisionFollowupReadPorts
  readonly selector: DecisionMonitorSelector
}): NonNullable<DecisionFollowupWritePorts['sampleConsumer']> {
  assertEnterpriseScope(deps.scope)
  const scope = { ...deps.scope },
    tx: DecisionMonitorSampleTransaction = {
      ...(deps.monitorTransaction.assessContinuity
        ? {
            assessContinuity: (
              ...args: Parameters<NonNullable<DecisionMonitorSampleTransaction['assessContinuity']>>
            ) => deps.monitorTransaction.assessContinuity!(...args),
          }
        : {}),
      requireCurrentProcessing: (...args) =>
        deps.monitorTransaction.requireCurrentProcessing(...args),
      readMonitor: (...args) => deps.monitorTransaction.readMonitor(...args),
      hasEconomicSample: (...args) => deps.monitorTransaction.hasEconomicSample(...args),
      readState: (...args) => deps.monitorTransaction.readState(...args),
      append: (...args) => deps.monitorTransaction.append(...args),
      readSample: (context, scope, input) =>
        deps.followupReader.readSampleInSnapshot(
          context,
          scope,
          input,
          deps.followupTransaction,
          'process',
        ),
    }
  return {
    async observe(context: RequestContext, samples: readonly DecisionFollowupSample[]) {
      const comparisonId = samples[0]?.sourceComparisonId,
        keys = new Set<string>()
      for (const sample of samples) {
        if (
          sample.organizationId !== scope.organizationId ||
          sample.dataMode !== scope.dataMode ||
          sample.sourceComparisonId !== comparisonId ||
          keys.has(sample.metric)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        assertEnterpriseUuid(sample.sourceComparisonId)
        assertEnterpriseUuid(sample.serviceId)
        keys.add(sample.metric)
      }
      for (const sample of samples) {
        const input = { comparisonId: sample.sourceComparisonId, metric: sample.metric }
        const verified = await tx.readSample(context, scope, input)
        if (
          verified.sourceComparisonHash !== sample.sourceComparisonHash ||
          verified.economicSampleKey !== sample.economicSampleKey ||
          verified.serviceId !== sample.serviceId
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const monitorIds = await deps.selector.currentForSample(context, scope, verified)
        for (const monitorId of new Set(monitorIds)) {
          assertEnterpriseUuid(monitorId)
          await deps.consumer.consume(context, { scope, monitorId, ...input }, tx)
        }
      }
    },
  }
}
