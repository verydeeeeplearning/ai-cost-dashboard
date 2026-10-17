import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { assertDecisionExecutionObservation } from '@/domain/enterprise/decision-execution-plan'
import { assertDecisionApplicationCoverage } from '@/domain/enterprise/decision-application-coverage'
import {
  assertRegisteredSupplyChainObservation,
  SUPPLY_CHAIN_OBSERVATION_METHOD,
} from '@/domain/enterprise/registered-supply-chain-observation'
import {
  assertEnterpriseCaptureSpec,
  decideEnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import { createDecisionFactObservation } from '@/domain/enterprise/decision-fact-observation'
import { evaluateSupplyChainObservationCosts } from '@/domain/enterprise/token-supply-chain-cost'
import type { SupplyChainFollowupInput } from '@/domain/enterprise/supply-chain-followup'
import type { DecisionFollowupComparisonInput } from '@/domain/enterprise/decision-followup-comparison'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import type { DecisionRecord } from '@/domain/enterprise/decision-case'
import type { ObservationReadPorts } from './ports/observation-unit-of-work'
import type { StoredSupplyChainEvaluation } from './dtos/supply-chain-evaluation'
import type { DecisionExecutionView } from './dtos/decision-execution-plan'
import { readFixedRegisteredWorkloadResult } from './verify-fixed-workload-result-packets'
import { decisionFactDataReferences } from './decision-fact-access'
import { enterpriseRevisionHash } from './revision-hash'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const present = <T>(value: T | null | undefined): T => {
  if (value == null) throw new PlatformError('NOT_FOUND')
  return value
}
export async function readRegisteredSupplyChainObservation(
  context: RequestContext,
  tx: ObservationReadPorts,
  hasher: Hasher,
  input: {
    readonly expected: StoredSupplyChainEvaluation
    readonly selection: DecisionRecord
    readonly plans: readonly DecisionExecutionView[]
    readonly evidenceRevisionId: string
    readonly evidenceHash?: string
    readonly legacyInput?: DecisionFollowupComparisonInput
  },
): Promise<Omit<SupplyChainFollowupInput, 'expected'>> {
  const scope = { organizationId: input.expected.organizationId, dataMode: input.expected.dataMode }
  const evidenceContext = { scope: 'organization' as const, ...scope }
  const evidence = present(await tx.evidence.getEvidence(evidenceContext, input.evidenceRevisionId))
  const source = present(
    await tx.evidence.getSourceRevision(evidenceContext, evidence.sourceRevisionId),
  )
  const control = present(await tx.evidence.getSourceControl(evidenceContext, source.id))
  if (evidence.context.scope !== 'organization' || source.context.scope !== 'organization')
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  assertSameEnterpriseScope(scope, evidence.context)
  assertSameEnterpriseScope(scope, source.context)
  const rights = await tx.evidence.requireCurrentRights(
    evidenceContext,
    source.id,
    ['read', 'internal_report'],
    context.now.toISOString(),
  )
  if (
    control.state !== 'available' ||
    rights.sourceRevisionId !== source.id ||
    rights.sourceKind !== source.sourceKind ||
    evidence.provenance.sourceKind !== source.sourceKind ||
    !(['read', 'internal_report'] as const).every(
      (use) => decideEnterpriseSourceUse(rights, use, context.now.toISOString()).allowed,
    )
  )
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: scope.organizationId,
    action: 'enterprise.read',
    references: [
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
    ],
  })
  if (
    evidence.method !== SUPPLY_CHAIN_OBSERVATION_METHOD ||
    (input.evidenceHash && evidence.payloadHash !== input.evidenceHash) ||
    (await enterpriseRevisionHash(evidence, hasher)) !== evidence.payloadHash ||
    (await enterpriseRevisionHash(source, hasher)) !== source.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const capture = present(await tx.evidence.getCapture(evidenceContext, evidence.captureRevisionId))
  if (
    capture.sourceRevisionId !== source.id ||
    capture.storage.kind !== 'native' ||
    capture.capture.mode !== 'stored' ||
    (await enterpriseRevisionHash(capture, hasher)) !== capture.payloadHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    Date.parse(capture.capture.capturedAt) > context.now.getTime() ||
    Date.parse(evidence.createdAt) > context.now.getTime()
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  const bytes = present(
    await tx.evidence.readCaptureBytes(evidenceContext, capture.id, context.now.toISOString()),
  )
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  // 등록 포맷은 UTF8 canonical JSON만 사용하므로 hash helper로 실제 원문을 대사합니다.
  assertEnterpriseCaptureSpec(capture.capture, {
    hash: await hasher.sha256Hex(text),
    byteLength: bytes.length,
  })
  const packet: unknown = JSON.parse(text)
  assertRegisteredSupplyChainObservation(packet)
  if (canonicalJson(packet) !== text) throw new PlatformError('INTEGRITY_VIOLATION')
  assertSameEnterpriseScope(scope, packet.context)
  if (
    packet.billing.observedAt !== null &&
    Date.parse(packet.billing.observedAt) > Date.parse(capture.capture.capturedAt)
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  if (!same(packet.decisionRecordId, input.selection.id))
    throw new PlatformError('FINGERPRINT_CHANGED')
  const plan = input.plans.find((value) =>
    value.observations.some((row) => same(row.id, packet.executionObservationRevisionId)),
  )
  if (!plan) throw new PlatformError('NOT_FOUND')
  const observation = present(
    plan.observations.find((row) => same(row.id, packet.executionObservationRevisionId)),
  )
  assertDecisionExecutionObservation(observation)
  assertSameEnterpriseScope(scope, observation)
  if (
    observation.payloadHash !== packet.executionObservationHash ||
    !same(observation.decisionRecordId, input.selection.id) ||
    !same(observation.serviceId, packet.context.serviceId) ||
    !same(observation.executionPlanId, plan.planId) ||
    Date.parse(input.selection.recordedAt) < Date.parse(input.expected.createdAt) ||
    Date.parse(observation.occurredAt) < Date.parse(input.selection.recordedAt) ||
    Date.parse(capture.capture.capturedAt) < Date.parse(observation.occurredAt) ||
    Date.parse(evidence.createdAt) < Date.parse(capture.capture.capturedAt)
  )
    throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  let coverage: DecisionFollowupComparisonInput['execution']['coverage'] = null
  if (packet.applicationCoverageRevisionId) {
    const fixed = present(
      await tx.applicationCoverages?.coverages.getById(scope, packet.applicationCoverageRevisionId),
    )
    assertDecisionApplicationCoverage(fixed)
    assertSameEnterpriseScope(scope, fixed)
    if (
      !same(fixed.caseId, input.expected.document.inputManifest.input.caseId) ||
      !same(fixed.decisionRecordId, input.selection.id) ||
      !same(fixed.executionObservationRevisionId, observation.id) ||
      !same(fixed.executionPlanRevisionId, plan.revisionId) ||
      fixed.populationId !== packet.context.populationId ||
      fixed.cohortId !== packet.context.cohortId ||
      fixed.countUnit !== packet.context.unit
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const execution = present(await tx.facts?.getFact(scope, fixed.sourceId, fixed))
    if (
      execution.id !== fixed.sourceFactRevisionId ||
      execution.fact.payloadHash !== fixed.sourceFactPayloadHash ||
      execution.fact.kind !== 'execution' ||
      execution.fact.operation === 'cancel' ||
      execution.fact.data.configurationKey !== packet.context.configurationKey ||
      execution.fact.data.appliedAt !== fixed.actualAppliedAt
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    await tx.evidence.requireCurrentRights(
      evidenceContext,
      fixed.rightsSourceRevisionId,
      ['read'],
      context.now.toISOString(),
    )
    coverage = {
      actualAppliedAt: fixed.actualAppliedAt,
      appliedCount: fixed.appliedCount,
      targetCount: fixed.targetCount,
      populationId: fixed.populationId,
      cohortId: fixed.cohortId,
      sourceRevisionId: fixed.id,
      sourceHash: fixed.payloadHash,
    }
  }
  const records: DecisionFact[] = [],
    missing: string[] = []
  for (const ref of packet.factRefs) {
    const captured = await tx.facts?.getFact(scope, ref.sourceId, ref)
    if (!captured) {
      missing.push('REGISTERED_FACT_MISSING')
      continue
    }
    const fact = captured.fact
    assertSameEnterpriseScope(scope, fact)
    if (
      fact.payloadHash !== ref.payloadHash ||
      (await hasher.sha256Hex(
        canonicalJson(
          Object.fromEntries(Object.entries(fact).filter(([key]) => key !== 'payloadHash')),
        ),
      )) !== ref.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const lineage = await tx.facts?.readLineage(scope, ref.sourceId, ref)
    if (
      fact.operation === 'cancel' ||
      !lineage ||
      lineage.state !== 'current' ||
      lineage.current?.payloadHash !== ref.payloadHash
    ) {
      missing.push('REGISTERED_FACT_NOT_CURRENT')
      continue
    }
    if (Date.parse(fact.observedAt) > Date.parse(capture.capture.capturedAt))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    records.push(fact)
  }
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: scope.organizationId,
    action: 'enterprise.read',
    references: decisionFactDataReferences(
      scope,
      records.map((row) => row.kind),
    ),
  })
  const actualResult = packet.registeredResult
    ? await readFixedRegisteredWorkloadResult(tx, context, scope, packet.registeredResult, hasher)
    : null
  const currentResultRestrictions: string[] = [],
    currentLaborRestrictions: string[] = []
  if (packet.registeredResult?.result.kind === 'dataset') {
    const dataset = present(
      await tx.measurements.getDatasetRevision(scope, packet.registeredResult.result.revisionId),
    )
    const current = await tx.measurements.currentDataset(scope, dataset.entityId)
    if (!current || !same(current.id, dataset.id))
      currentResultRestrictions.push('ACTUAL_MEASUREMENT_REPLACED')
  }
  if (input.legacyInput?.actualLabor) {
    const dataset = input.legacyInput.actualLabor.dataset
    const current = await tx.measurements.currentDataset(scope, dataset.entityId)
    if (!current || !same(current.id, dataset.id))
      currentLaborRestrictions.push('ACTUAL_LABOR_REPLACED')
  }
  const availableRefs = new Set(
    records.map((row) =>
      canonicalJson([row.sourceId, row.sourceRecordKey, row.sourceRevision, row.payloadHash]),
    ),
  )
  const relations = packet.costPolicy.eventRelations.filter((relation) =>
    relation.refs.every((ref) =>
      availableRefs.has(
        canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision, ref.payloadHash]),
      ),
    ),
  )
  if (relations.length !== packet.costPolicy.eventRelations.length)
    missing.push('REGISTERED_RECONCILIATION_REFERENCE_MISSING')
  if (records.some((row) => row.kind === 'billing' && row.data.estimated))
    missing.push('ACTUAL_BILLING_ESTIMATED')
  const provided = evaluateSupplyChainObservationCosts({
    observation: createDecisionFactObservation({
      context: {
        ...scope,
        serviceKey: packet.context.serviceKey,
        period: packet.context.period,
        populationId: packet.context.populationId,
        cohortId: packet.context.cohortId,
        configurationKey: packet.context.configurationKey,
        definitionKey: packet.context.definitionKey,
        unit: packet.context.unit,
      },
      records,
      selectedAttempts: [],
      tokenSemantics: [],
    }),
    currency: input.expected.document.result.context.currency,
    costBasis: input.expected.document.result.context.costBasis,
    adjustmentPolicy: packet.costPolicy.adjustmentPolicy,
    eventRelations: relations,
    additionalComponents: [],
    missingComponents: [...new Set(missing)],
  })
  const confirmsObservation =
    ['synthetic_fixture', 'telemetry', 'organization_invoice'].includes(source.sourceKind) &&
    !['estimated', 'unknown'].includes(evidence.obtainedBy)
  const actualProvidedCosts = confirmsObservation
    ? provided
    : { ...provided, evidenceKind: 'assumed' as const }
  const alternative = input.expected.document.result.rows.find(
    (row) => row.alternativeRevisionId === input.selection.selectedAlternativeRevisionId,
  )
  const rollbackAt =
    plan.observations
      .filter((row) => row.outcome === 'rolled_back')
      .map((row) => row.occurredAt)
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null
  const applicationRestrictions =
    plan.fields.state === 'rolled_back' && rollbackAt === null ? ['ROLLBACK_TIME_UNCONFIRMED'] : []
  const basis = {
    ...scope,
    serviceId: packet.context.serviceId,
    period: packet.context.period,
    currency: input.expected.document.result.context.currency,
    recognitionBasis: input.expected.document.result.context.costBasis,
    scopeKey: 'provided_records_and_declared_components',
    populationId: packet.context.populationId,
    cohortId: packet.context.cohortId,
    cohortBasis: 'cohort_complete' as const,
    definitionRevisionIds: [packet.context.definitionRevisionId],
  }
  const followup: DecisionFollowupComparisonInput = input.legacyInput ?? {
    basis,
    originalPlan: {
      evaluationRunId: input.expected.id,
      fingerprint: input.expected.document.fingerprint,
      caseRevisionId: input.expected.caseRevisionId,
      alternativeRevisionId: input.selection.selectedAlternativeRevisionId!,
      period: input.expected.document.result.context.period,
      cost:
        alternative?.cost.status === 'calculated'
          ? {
              ...basis,
              period: input.expected.document.result.context.period,
              amount: alternative.cost.value.amount,
              complete: true,
            }
          : null,
    },
    execution: {
      observation,
      planRevisionId: plan.revisionId,
      plannedStart: plan.fields.plannedStart,
      coverage,
      rollbackAt,
    },
    adjustedPlanCost: null,
    actualCosts: [],
    actualCostObservedAt: packet.billing.observedAt,
    adjustedOutcome: null,
    actualOutcome: null,
    adjustedLabor: null,
    actualLabor: null,
    syntheticDependency: evidence.provenance.syntheticDependency || scope.dataMode === 'demo',
  }
  if (
    input.legacyInput &&
    (input.legacyInput.execution.observation.id !== observation.id ||
      input.legacyInput.execution.observation.payloadHash !== observation.payloadHash)
  )
    throw new PlatformError('FINGERPRINT_CHANGED')
  return {
    followup: input.legacyInput
      ? { ...followup, execution: { ...followup.execution, rollbackAt } }
      : followup,
    actualResult,
    actualProvidedCosts,
    currentResultRestrictions,
    currentLaborRestrictions,
    applicationRestrictions,
    appliedConfiguration: {
      observationRevisionId: observation.id,
      observationHash: observation.payloadHash,
      configurationKey: packet.context.configurationKey,
      configurationHash: packet.context.configurationHash,
      evidenceRevisionId: evidence.id,
      evidenceHash: evidence.payloadHash,
    },
    billing: confirmsObservation
      ? packet.billing
      : { ...packet.billing, closed: null, allPaidAttemptsConfirmed: null },
    cash: null,
  }
}
