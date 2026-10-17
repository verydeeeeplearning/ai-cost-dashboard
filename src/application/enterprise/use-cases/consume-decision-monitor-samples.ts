import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  bundleDecisionWorkSignals,
  reduceDecisionWorkSignalOccurrence,
} from '@/domain/enterprise/decision-work-signal'
import { evaluateReviewCondition } from '@/domain/enterprise/review-condition'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  DecisionMonitorSampleTransaction,
  DecisionMonitorSampleUnitOfWork,
} from '../ports/decision-monitor-samples'
import type {
  ConsumeDecisionMonitorSampleInput,
  ConsumeDecisionMonitorSampleResult,
  DecisionMonitorSpecification,
} from '../dtos/decision-monitor-samples'
import type { DecisionFollowupSample } from '../dtos/decision-followup-sample'
const hash = /^[a-f0-9]{64}$/
const sameScope = (expected: EnterpriseScope, actual: EnterpriseScope) =>
  expected.organizationId === actual.organizationId && expected.dataMode === actual.dataMode
const sameCohort = (monitor: DecisionMonitorSpecification, sample: DecisionFollowupSample) =>
  monitor.cohort.populationId === sample.cohort.populationId &&
  monitor.cohort.cohortId === sample.cohort.cohortId &&
  monitor.cohort.basis === sample.cohort.basis &&
  JSON.stringify(monitor.cohort.definitionRevisionIds.map((id) => id.toLowerCase()).sort()) ===
    JSON.stringify(sample.cohort.definitionRevisionIds.map((id) => id.toLowerCase()).sort())

export class ConsumeDecisionMonitorSamples {
  constructor(
    private readonly deps: {
      unitOfWork: DecisionMonitorSampleUnitOfWork
      capabilities: EnterpriseCapabilities
    },
  ) {}
  private validate(
    c: RequestContext,
    input: ConsumeDecisionMonitorSampleInput,
    monitor: DecisionMonitorSpecification,
    sample: DecisionFollowupSample,
  ) {
    if (
      !sameScope(input.scope, monitor) ||
      !sameScope(input.scope, sample) ||
      monitor.id !== input.monitorId ||
      sample.serviceId !== monitor.serviceId ||
      sample.sourceComparisonId !== input.comparisonId ||
      sample.metric !== input.metric ||
      monitor.condition.metric !== input.metric
    )
      throw new PlatformError('NOT_FOUND')
    for (const id of [
      monitor.id,
      monitor.serviceId,
      monitor.targetRevisionId,
      monitor.conditionRevisionId,
      sample.sourceComparisonId,
      sample.execution.planId,
      sample.execution.planRevisionId,
      sample.execution.observationRevisionId,
    ])
      assertEnterpriseUuid(id)
    if (
      !hash.test(sample.sourceComparisonHash) ||
      !hash.test(sample.economicSampleKey) ||
      !hash.test(monitor.conditionPayloadHash) ||
      !sample.producerEventKey.trim() ||
      sample.producerEventKey.length > 512 ||
      monitor.policy.revisionId !== monitor.conditionRevisionId ||
      !['cost_change', 'quality_change'].includes(monitor.causeType) ||
      !['calculated', 'unknown'].includes(sample.status) ||
      (sample.status === 'calculated' &&
        (typeof sample.value !== 'string' || sample.sourcePins.length === 0))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (!sample.syntheticDependency) throw new PlatformError('VALIDATION_BLOCKED')
    assertEnterpriseTimestamp(sample.generatedAt, 'generatedAt')
    if (Date.parse(sample.generatedAt) > c.now.getTime())
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const date of [
      sample.observedAt,
      sample.cohort.observedUntil,
      sample.execution.actualAppliedAt,
    ])
      if (date !== null) assertEnterpriseTimestamp(date, 'observedAt')
    if (
      sample.observedAt !== null &&
      Date.parse(sample.observedAt) > Date.parse(sample.generatedAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const pin of sample.sourcePins) {
      assertEnterpriseUuid(pin.id)
      if (!hash.test(pin.payloadHash) || !pin.kind.trim())
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    for (const ids of [monitor.cohort.definitionRevisionIds, sample.cohort.definitionRevisionIds]) {
      if (new Set(ids.map((id) => id.toLowerCase())).size !== ids.length)
        throw new PlatformError('INTEGRITY_VIOLATION')
      ids.forEach((id) => assertEnterpriseUuid(id))
    }
  }
  async consume(
    c: RequestContext,
    input: ConsumeDecisionMonitorSampleInput,
    transaction?: DecisionMonitorSampleTransaction,
  ): Promise<ConsumeDecisionMonitorSampleResult> {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.monitorId)
    assertEnterpriseUuid(input.comparisonId)
    const work = async (
      tx: DecisionMonitorSampleTransaction,
    ): Promise<ConsumeDecisionMonitorSampleResult> => {
      await tx.requireCurrentProcessing(c, input.scope, input.monitorId)
      const monitor = await tx.readMonitor(input.scope, input.monitorId)
      if (!monitor) throw new PlatformError('NOT_FOUND')
      if (monitor.condition.metric !== input.metric) throw new PlatformError('NOT_FOUND')
      const sample = await tx.readSample(c, input.scope, {
        comparisonId: input.comparisonId,
        metric: input.metric,
      })
      this.validate(c, input, monitor, sample)
      await tx.requireCurrentProcessing(c, input.scope, input.monitorId, sample)
      if (
        await tx.hasEconomicSample(
          input.scope,
          monitor.id,
          monitor.policy.payloadHash,
          sample.economicSampleKey,
        )
      )
        return {
          status: 'replayed',
          transition: 'replayed',
          notify: false,
          occurrence: null,
          reasonCode: 'ECONOMIC_SAMPLE_REPLAYED',
        }
      if (sample.observedAt === null)
        return {
          status: 'undetermined',
          transition: null,
          notify: false,
          occurrence: null,
          reasonCode: 'OBSERVATION_TIME_MISSING',
        }
      const comparable = sample.status === 'calculated' && sameCohort(monitor, sample)
      const data = comparable
        ? {
            metric: {
              metric: sample.metric,
              value: sample.value!,
              unit: sample.unit,
              period: sample.period,
            },
          }
        : {}
      const severity =
        monitor.majorCondition &&
        evaluateReviewCondition(monitor.majorCondition, { ...data, now: sample.observedAt }) ===
          'matched'
          ? ('major' as const)
          : ('minor' as const)
      const bundle = bundleDecisionWorkSignals(
        input.scope,
        monitor.policy,
        [
          {
            ...input.scope,
            serviceId: monitor.serviceId,
            targetRevisionId: monitor.targetRevisionId,
            causeType: monitor.causeType,
            causeRevisionId: monitor.targetRevisionId,
            source: {
              revisionId: sample.sourceComparisonId,
              payloadHash: sample.sourceComparisonHash,
            },
            observedAt: sample.observedAt,
            syntheticDependency: sample.syntheticDependency,
            access: 'accessible',
            severity,
            condition: monitor.condition,
            data,
            contractRenewalAt: null,
          },
        ],
        c.now.toISOString(),
      ).bundles[0]
      if (!bundle) throw new PlatformError('INTEGRITY_VIOLATION')
      const prior = await tx.readState(c, input.scope, bundle.naturalKey)
      if (prior) {
        assertEnterpriseUuid(prior.revisionId)
        if (!Number.isSafeInteger(prior.generation) || prior.generation < 1)
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      const continuity =
        prior?.occurrence.normalSince && bundle.match === 'not_matched' && tx.assessContinuity
          ? await tx.assessContinuity(input.scope, sample, prior.occurrence.normalSince)
          : null
      const restrictionCode =
        continuity && !continuity.continuous ? continuity.reasonCode : undefined
      const reduction = reduceDecisionWorkSignalOccurrence(
        bundle.naturalKey,
        monitor.policy,
        prior?.occurrence ?? null,
        {
          source: bundle.sources[0]!,
          observedAt: bundle.observedAt,
          match: restrictionCode ? 'undetermined' : bundle.match,
          severity: bundle.severity,
        },
      )
      if (reduction.action === 'replayed' || reduction.action === 'ignored')
        return {
          status: reduction.action === 'replayed' ? 'replayed' : 'ignored',
          transition: reduction.action,
          notify: false,
          occurrence: reduction.state,
          reasonCode: 'UNCHANGED_OR_STALE_OBSERVATION',
        }
      if (!reduction.state)
        return {
          status: 'undetermined',
          transition: reduction.action,
          notify: false,
          occurrence: null,
          reasonCode: 'SAMPLE_NOT_COMPARABLE',
        }
      await tx.requireCurrentProcessing(c, input.scope, input.monitorId, sample)
      await tx.append({
        monitor,
        sample,
        expectedRevisionId: prior?.revisionId ?? null,
        expectedGeneration: prior?.generation ?? 0,
        occurrence: reduction.state,
        transition: reduction.action,
        notify: reduction.notify,
        ...(restrictionCode ? { restrictionCode } : {}),
      })
      return {
        status: 'captured',
        transition: reduction.action,
        notify: reduction.notify,
        occurrence: reduction.state,
        reasonCode:
          restrictionCode ?? (bundle.match === 'undetermined' ? 'SAMPLE_NOT_COMPARABLE' : null),
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
