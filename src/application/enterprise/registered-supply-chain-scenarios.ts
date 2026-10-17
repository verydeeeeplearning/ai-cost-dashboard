import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterprisePeriod,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import type { EnterpriseEvidenceRevision } from '@/domain/enterprise/evidence-source'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import type { RegisteredWorkloadResultPacket } from './registered-workload-result'
import {
  evaluateSupplyChainCapacity,
  type SupplyChainCapacityBasis,
  type SupplyChainScenarioCapacity,
} from '@/domain/enterprise/supply-chain-capacity'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
} from '@/domain/enterprise/discount-factor'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { SupplyChainComparisonInput } from './supply-chain-comparison'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import { parseRegisteredSupplyChainScenario } from './registered-supply-chain-scenario-capture'
import { requireEvidenceReferenceAccess, evidenceTargets } from './evidence-reference-access'
import { requireWorkloadResultBindingAccess } from './workload-result-binding-access'
import { enterpriseRevisionHash } from './revision-hash'
import { sameEnterprisePeriod, type AlternativeRevision } from '@/domain/enterprise/alternative'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import {
  projectRegisteredScenarioCosts,
  projectRegisteredScenarioCash,
  requireRegisteredScenarioMoneyReportAccess,
} from './registered-supply-chain-scenario-money'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { decisionEvidenceDataKind } from './decision-target-access'
import {
  assertWorkloadRequirementRevision,
  type WorkloadEligibilityCheck,
} from '@/domain/enterprise/workload-requirement'
import { evaluateRegisteredEndpointPolicy } from './registered-supply-chain-endpoint-policy'

import type {
  RegisteredScenarioCashComparison,
  RegisteredSupplyChainScenario,
} from './registered-supply-chain-scenario-contract'
export type {
  RegisteredScenarioRevisionRef,
  RegisteredScenarioCosts,
  RegisteredScenarioCashComparison,
  RegisteredSupplyChainScenario,
} from './registered-supply-chain-scenario-contract'

/** 같은 snapshot에서 원천의 현재 권리를 먼저 확인한 등록 선언만 전달합니다. */
export function isRegisteredCompanyApiScenario(input: {
  readonly alternative: Pick<
    AlternativeRevision,
    | 'id'
    | 'changeType'
    | 'workloadResultBindings'
    | 'requirementRevisionId'
    | 'outcomeDefinitionRevisionId'
  >
  readonly declaration: RegisteredSupplyChainScenario
  readonly packet: RegisteredWorkloadResultPacket | null
  readonly evidence: EnterpriseEvidenceRevision
  readonly configurationHash: string
}): boolean {
  const { alternative, declaration, packet, evidence, configurationHash } = input
  const binding = packet?.binding,
    metadata = packet?.metadata
  return (
    alternative.changeType === 'api' &&
    declaration.supplyKind === 'model_endpoint' &&
    declaration.topology === null &&
    alternative.id === declaration.alternativeRevisionId &&
    evidence.context.scope === 'organization' &&
    ['synthetic_fixture', 'commercial_contract'].includes(evidence.provenance.sourceKind) &&
    evidence.completeness === 'complete' &&
    binding !== null &&
    binding !== undefined &&
    metadata !== null &&
    metadata !== undefined &&
    binding.sourceContext.scope === 'organization' &&
    binding.organizationId === evidence.context.organizationId &&
    binding.dataMode === evidence.context.dataMode &&
    binding.applicability === 'direct' &&
    binding.metadataHash !== null &&
    binding.definitionRevisionId === alternative.outcomeDefinitionRevisionId &&
    binding.requirementRevisionId === alternative.requirementRevisionId &&
    binding.requirementRevisionId === declaration.requirementRevisionId &&
    declaration.configuration.configurationHash === configurationHash &&
    metadata.configurationHash === configurationHash &&
    binding.target.configurationHash === configurationHash &&
    (alternative.workloadResultBindings ?? []).some(
      (value) => canonicalJson(value) === canonicalJson(binding),
    )
  )
}
export interface RegisteredScenarioCapacityInput {
  readonly scenarioId: string
  readonly declaration: RegisteredSupplyChainScenario
  readonly sourceRef: EnterpriseEvidenceRef
  readonly sourceHash: string
  readonly evidence: EnterpriseEvidenceRevision
  readonly basis: SupplyChainCapacityBasis
  readonly packet: RegisteredWorkloadResultPacket | null
  readonly dataset: MeasurementDatasetRevision | null
  readonly deadlineRequirement: {
    readonly statistic: 'p95' | 'p99' | 'maximum'
    readonly limitMs: string
  } | null
  /** 같은 snapshot에서 고정 model_endpoint 참조를 확인한 서버 내부 상태입니다. */
  readonly modelEndpointConfirmed?: boolean
  readonly policyCheck?: WorkloadEligibilityCheck
}
export function projectRegisteredScenarioCapacity(
  input: RegisteredScenarioCapacityInput,
): SupplyChainScenarioCapacity {
  const { declaration, packet, dataset, evidence, basis, sourceRef } = input
  const probe = declaration.probe
  if (probe) assertEnterprisePeriod(probe.observedPeriod)
  const observedMs = probe
    ? Date.parse(probe.observedPeriod.end) - Date.parse(probe.observedPeriod.start)
    : 0
  const comparable = !!(
    probe &&
    observedMs > 0 &&
    probe.replicas === 1 &&
    evidence.obtainedBy === 'measured' &&
    evidence.completeness === 'complete' &&
    evidence.measurementBoundary === 'one_replica_complete_lifecycle' &&
    packet?.binding?.result.kind === 'dataset' &&
    packet.applicability === 'direct' &&
    (packet.quality.status === 'calculated' ||
      (packet.counts?.evaluated === '0' && packet.counts.jointPassed === '0')) &&
    packet.metadata &&
    packet.counts &&
    packet.counts.missing === '0' &&
    packet.metadata.missingCount === '0' &&
    packet.metadata.sampleMethod === 'full_population' &&
    packet.metadata.basis !== 'documented' &&
    packet.metadata.sampleCount === packet.counts.evaluated &&
    packet.metadata.configurationHash === declaration.configuration.configurationHash &&
    canonicalJson(packet.binding.result) === canonicalJson(basis.resultBinding.result) &&
    dataset &&
    dataset.id === packet.binding.result.revisionId &&
    dataset.payloadHash === packet.binding.result.payloadHash &&
    dataset.completeness.kind === 'complete' &&
    dataset.cohort.closed &&
    dataset.cohort.basis === 'cohort_complete' &&
    Date.parse(probe.observedPeriod.start) >= Date.parse(dataset.period.start) &&
    Date.parse(probe.observedPeriod.end) <= Date.parse(dataset.cohort.observedUntil) &&
    Date.parse(probe.observedPeriod.end) <= Date.parse(dataset.period.end) &&
    dataset.records.every(
      (record) =>
        Date.parse(record.occurredAt) >= Date.parse(probe.observedPeriod.start) &&
        Date.parse(record.occurredAt) < Date.parse(probe.observedPeriod.end),
    )
  )
  // 관측 분모를 보존한 조건부 기간 투영입니다. 미래 처리량을 보장하지 않습니다.
  const exactQuantity =
    comparable && packet?.counts
      ? multiplyRational(
          decimalRational(packet.counts.jointPassed),
          multiplyRational(
            decimalRational(declaration.hours),
            rational(3600000n, BigInt(observedMs)),
          ),
        )
      : null
  const quantity = exactQuantity === null ? null : roundRational12(exactQuantity).toString()
  const topology = declaration.topology ?? {
    physicalChipsPerReplica: null,
    physicalChipIds: [],
    rentalChipBundle: 1,
    minimumCommittedChips: 0,
    minimumRentalHours: declaration.hours,
    allocatedPhysicalChips: null,
    recipeFits: null,
  }
  const endpoint =
    declaration.supplyKind === 'model_endpoint' &&
    declaration.topology === null &&
    input.modelEndpointConfirmed === true
  const originalChecks =
    packet?.checks ??
    (['quality', 'slo', 'capability', 'policy'] as const).map((condition) => ({
      condition,
      state: 'unknown' as const,
      basis: 'unknown' as const,
      reason: '같은 업무의 등록 결과가 없습니다.',
    }))
  const checks = input.policyCheck
    ? [...originalChecks.filter((check) => check.condition !== 'policy'), input.policyCheck]
    : originalChecks
  const evaluation = evaluateSupplyChainCapacity({
    basis,
    demand: declaration.demand,
    hours: declaration.hours,
    deadlineRequirement: input.deadlineRequirement,
    alternatives: [
      {
        id: declaration.alternativeRevisionId,
        mode: declaration.mode,
        checks,
        capacity: endpoint
          ? null
          : {
              goodput: {
                basis,
                evidenceRef: sourceRef,
                quantity,
                ...(exactQuantity === null
                  ? {}
                  : {
                      exactQuantity: {
                        numerator: exactQuantity.numerator.toString(),
                        denominator: exactQuantity.denominator.toString(),
                      },
                    }),
                representation: comparable ? 'per_replica_period' : 'observed_total',
                jointBasis: comparable ? 'direct_joint' : 'unknown',
                includedLossDimensions: comparable ? ['quality_rejection', 'SLO_rejection'] : [],
                additionalLosses: [],
              },
              ...topology,
              topologyEvidenceRef: sourceRef,
              allocationEvidenceRef: topology.allocatedPhysicalChips === null ? null : sourceRef,
              allocationContext:
                topology.allocatedPhysicalChips === null
                  ? null
                  : {
                      organizationId: basis.organizationId,
                      dataMode: basis.dataMode,
                      serviceKey: basis.serviceKey,
                      period: basis.period,
                      populationId: basis.populationId,
                      cohortId: basis.cohortId,
                      configurationKey: basis.configurationKey,
                      definitionKey: basis.definitionKey,
                      unit: basis.unit,
                    },
            },
        deadline: declaration.deadline
          ? {
              ...declaration.deadline,
              basis,
              evidenceRef: sourceRef,
              valueMs: comparable ? declaration.deadline.valueMs : null,
            }
          : null,
        technicalTail: null,
        failureDomainKeys: declaration.failureDomainKeys,
        reserveFailureDomainKeys: declaration.reserveFailureDomainKeys,
      },
    ],
  })
  return {
    scenarioId: input.scenarioId,
    alternativeRevisionId: declaration.alternativeRevisionId,
    sourceRef,
    sourceHash: input.sourceHash,
    evaluation,
    costs: null,
  }
}
export class RegisteredSupplyChainScenarioResolver {
  constructor(private readonly deps: { readonly hasher: Hasher }) {}
  async prepare(
    context: RequestContext,
    base: Pick<SupplyChainComparisonInput, 'caseRevision' | 'registeredResults'> & {
      readonly alternatives: readonly Pick<
        AlternativeRevision,
        | 'id'
        | 'changeType'
        | 'period'
        | 'requirementRevisionId'
        | 'outcomeDefinitionRevisionId'
        | 'workloadResultBindings'
        | 'publicEvidenceTransfer'
      >[]
    },
    tx: EnterpriseReadPorts,
    scenarioIds: readonly string[],
    purpose: 'read' | 'process' = 'process',
  ): Promise<Pick<SupplyChainComparisonInput, 'capacity' | 'contractCash' | 'evidence'>> {
    if (scenarioIds.length > 16 || new Set(scenarioIds).size !== scenarioIds.length)
      throw new PlatformError('QUOTA_EXCEEDED')
    if (!scenarioIds.length) return { capacity: null, contractCash: null, evidence: [] }
    const scope = {
      organizationId: base.caseRevision.organizationId,
      dataMode: base.caseRevision.dataMode,
    }
    const capacity: SupplyChainScenarioCapacity[] = []
    const cashDeclarations: RegisteredScenarioCashComparison[] = []
    const policyChecks = new Map<string, WorkloadEligibilityCheck[]>()
    for (const id of scenarioIds) {
      try {
        assertEnterpriseUuid(id, 'scenarioId')
      } catch {
        throw new PlatformError('VALIDATION_REQUIRED')
      }
      const fixed = await this.read(context, base.caseRevision, tx, id, purpose)
      const declared = fixed.declaration
      const alternative = base.alternatives.find(
        (value) => value.id === declared.alternativeRevisionId,
      )
      if (
        !alternative ||
        declared.caseRevisionId !== base.caseRevision.id ||
        declared.requirementRevisionId !== alternative.requirementRevisionId ||
        !sameEnterprisePeriod(alternative.period, base.caseRevision.period)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (alternative.outcomeDefinitionRevisionId === null)
        throw new PlatformError('VALIDATION_REQUIRED')
      const definition = await tx.measurements.getOutcomeDefinition(
        scope,
        alternative.outcomeDefinitionRevisionId,
      )
      const requirement = alternative.requirementRevisionId
        ? await tx.measurements.getRequirement(scope, alternative.requirementRevisionId)
        : null
      if (!definition || !requirement) throw new PlatformError('EVIDENCE_UNAVAILABLE')
      assertSameEnterpriseScope(base.caseRevision, definition)
      assertSameEnterpriseScope(base.caseRevision, requirement)
      assertWorkloadRequirementRevision(requirement, definition)
      if (
        (definition.unit !== 'item' && definition.unit !== 'request') ||
        definition.id !== base.caseRevision.outcomeDefinitionRevisionId ||
        requirement.id !== base.caseRevision.requirementRevisionId ||
        definition.serviceId !== fixed.serviceId ||
        !sameEnterprisePeriod(definition.period, base.caseRevision.period)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (
        (await enterpriseRevisionHash(definition, this.deps.hasher)) !== definition.payloadHash ||
        (await enterpriseRevisionHash(requirement, this.deps.hasher)) !== requirement.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const packet =
        base.registeredResults.find((value) => value.alternativeRevisionId === alternative.id)
          ?.packet ?? null
      const binding = packet?.binding ?? null
      if (binding) {
        if (
          !alternative.workloadResultBindings?.some(
            (value) => canonicalJson(value) === canonicalJson(binding),
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        await requireWorkloadResultBindingAccess(
          tx,
          context,
          scope,
          [binding],
          purpose,
          this.deps.hasher,
        )
      }
      const dataset =
        binding?.result.kind === 'dataset'
          ? await tx.measurements.getDatasetRevision(scope, binding.result.revisionId)
          : null
      const configuration = declared.configuration
      const configurationHash = await this.deps.hasher.sha256Hex(
        canonicalJson({
          modelKey: configuration.modelKey,
          engineKey: configuration.engineKey,
          precisionKey: configuration.precisionKey,
          inputTokens: configuration.inputTokens,
          outputTokens: configuration.outputTokens,
          concurrency: configuration.concurrency,
        }),
      )
      const policyCheck = evaluateRegisteredEndpointPolicy(
        requirement,
        declared.endpointPolicy ?? null,
        fixed.evidence,
      )
      policyChecks.set(alternative.id, [...(policyChecks.get(alternative.id) ?? []), policyCheck])
      // 회사가 등록한 API 구조만 확인합니다. 가격·QA·정책·할당 확보를 여기서 통과시키지 않습니다.
      let modelEndpointConfirmed = isRegisteredCompanyApiScenario({
        alternative,
        declaration: declared,
        packet,
        evidence: fixed.evidence,
        configurationHash,
      })
      const transfer = alternative.publicEvidenceTransfer
      if (
        declared.supplyKind === 'model_endpoint' &&
        transfer?.selection.kind === 'model_endpoint'
      ) {
        if (!tx.registeredPublicSelections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        if (
          (await this.deps.hasher.sha256Hex(canonicalJson(transfer.selection))) !==
          transfer.selectionHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const resolved = await tx.registeredPublicSelections.read(transfer.selection, purpose)
        if (
          resolved.referenceManifestHash !== transfer.referenceManifestHash ||
          canonicalJson(resolved.selection) !== canonicalJson(transfer.selection)
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
        modelEndpointConfirmed =
          declared.configuration.modelKey === transfer.selection.catalog.modelId
      }
      const basis: SupplyChainCapacityBasis = {
        organizationId: base.caseRevision.organizationId,
        dataMode: base.caseRevision.dataMode,
        serviceKey: definition.serviceId,
        period: base.caseRevision.period,
        populationId: definition.populationId,
        cohortId: binding?.target.cohortId ?? 'scenario-unconfirmed',
        configurationKey: binding?.target.configurationKey ?? declared.configuration.modelKey,
        definitionKey: definition.id,
        unit: definition.unit,
        definitionRevisionId: definition.id,
        definitionHash: definition.payloadHash,
        requirementRevisionId: requirement.id,
        requirementHash: requirement.payloadHash,
        resultBinding: binding
          ? {
              result: binding.result,
              metadataHash: binding.metadataHash,
              targetHash: binding.targetHash,
              applicability: binding.applicability,
            }
          : {
              result: {
                kind: 'evidence',
                revisionId: fixed.evidence.id,
                payloadHash: fixed.evidence.payloadHash,
              },
              metadataHash: null,
              targetHash: declared.configuration.configurationHash,
              applicability: 'unknown',
            },
        modelKey: declared.configuration.modelKey,
        engineKey: declared.configuration.engineKey,
        precisionKey: declared.configuration.precisionKey,
        inputTokens: declared.configuration.inputTokens,
        outputTokens: declared.configuration.outputTokens,
        concurrency: declared.configuration.concurrency,
      }
      const row = projectRegisteredScenarioCapacity({
        scenarioId: id,
        declaration: declared,
        sourceRef: fixed.sourceRef,
        sourceHash: fixed.sourceHash,
        evidence: fixed.evidence,
        basis,
        packet,
        dataset: configurationHash === configuration.configurationHash ? dataset : null,
        modelEndpointConfirmed,
        policyCheck,
        deadlineRequirement:
          requirement.maximumE2eMs === null
            ? null
            : { statistic: 'maximum', limitMs: requirement.maximumE2eMs },
      })
      const costs = declared.costs
        ? await projectRegisteredScenarioCosts(
            context,
            base.caseRevision,
            tx,
            row,
            declared.costs,
            purpose,
            this.deps.hasher,
          )
        : null
      capacity.push({ ...row, costs })
      if (declared.cashComparison) cashDeclarations.push(declared.cashComparison)
    }
    let contractCash: SupplyChainComparisonInput['contractCash'] = null
    if (cashDeclarations.length) {
      const unique = new Map(cashDeclarations.map((value) => [canonicalJson(value), value]))
      if (unique.size === 1) {
        const declared = cashDeclarations[0]!
        if (
          declared.keepAlternativeRevisionId !== base.caseRevision.baselineAlternativeRevisionId ||
          !base.alternatives.some((value) => value.id === declared.changeAlternativeRevisionId)
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        contractCash = await projectRegisteredScenarioCash(
          context,
          base.caseRevision,
          tx,
          declared,
          purpose,
          this.deps.hasher,
        )
      } else {
        const unknown = () =>
          unknownCost('CASH_COMPARISON_AMBIGUOUS', ['declared_keep_change_comparison'])
        contractCash = {
          futureCash: {
            keep: unknown(),
            change: unknown(),
            incrementalOutflow: unknown(),
            cashSavings: unknown(),
          },
          paymentSubsets: { initial: unknown(), transition: unknown(), dual_operation: unknown() },
          allocatedPeriodCostChange: unknown(),
          syntheticDependency: base.caseRevision.dataMode === 'demo',
        }
      }
    }
    return {
      capacity,
      contractCash,
      evidence: [...policyChecks].map(([alternativeRevisionId, checks]) => ({
        alternativeRevisionId,
        checks,
      })),
    }
  }
  /** 기존 capture parser·고정 원천을 재사용하며 보고용 금액은 다시 계산하지 않습니다. */
  async requireReportAccess(
    context: RequestContext,
    base: Pick<SupplyChainComparisonInput, 'caseRevision' | 'capacity'> & {
      readonly alternatives: readonly Pick<
        AlternativeRevision,
        'id' | 'requirementRevisionId' | 'period'
      >[]
    },
    tx: EnterpriseReadPorts,
    scenarioIds: readonly string[],
  ) {
    if (scenarioIds.length > 16 || new Set(scenarioIds).size !== scenarioIds.length)
      throw new PlatformError('QUOTA_EXCEEDED')
    for (const id of scenarioIds) {
      assertEnterpriseUuid(id)
      const fixed = await this.read(context, base.caseRevision, tx, id, 'internal_report')
      const alternative = base.alternatives.find(
        (value) => value.id === fixed.declaration.alternativeRevisionId,
      )
      const saved = base.capacity?.find((value) => value.scenarioId === id)
      if (
        !alternative ||
        fixed.declaration.caseRevisionId !== base.caseRevision.id ||
        fixed.declaration.requirementRevisionId !== alternative.requirementRevisionId ||
        !sameEnterprisePeriod(alternative.period, base.caseRevision.period)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (
        !saved ||
        saved.alternativeRevisionId !== alternative.id ||
        saved.sourceHash !== fixed.sourceHash ||
        canonicalJson(saved.sourceRef) !== canonicalJson(fixed.sourceRef)
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      await requireRegisteredScenarioMoneyReportAccess(
        context,
        base.caseRevision,
        tx,
        fixed.declaration,
        this.deps.hasher,
      )
    }
  }
  private async read(
    context: RequestContext,
    decision: DecisionCaseRevision,
    tx: EnterpriseReadPorts,
    id: string,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const scope = {
      scope: 'organization' as const,
      organizationId: decision.organizationId,
      dataMode: decision.dataMode,
    }
    const evidence = await tx.evidence.getEvidence(scope, id)
    if (
      !evidence ||
      evidence.id !== id ||
      evidence.method !== 'registered-supply-chain-scenario/1' ||
      evidence.context.scope !== 'organization'
    )
      throw new PlatformError('EVIDENCE_UNAVAILABLE')
    assertSameEnterpriseScope(decision, evidence.context)
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: decision.organizationId,
      action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
      references: [
        {
          kind: 'organization',
          organizationId: decision.organizationId,
          dataKind: decisionEvidenceDataKind(evidence.provenance.sourceKind),
        },
      ],
    })
    const capture = await tx.evidence.getCapture(scope, evidence.captureRevisionId)
    if (
      !capture ||
      capture.capture.mode !== 'stored' ||
      capture.sourceRevisionId !== evidence.sourceRevisionId ||
      capture.capture.mimeType !== 'application/json' ||
      capture.capture.byteLength > 262144
    )
      throw new PlatformError('EVIDENCE_UNAVAILABLE')
    if (
      (await enterpriseRevisionHash(evidence, this.deps.hasher)) !== evidence.payloadHash ||
      (await enterpriseRevisionHash(capture, this.deps.hasher)) !== capture.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.evidence.requireCurrentRights(
      scope,
      evidence.sourceRevisionId,
      ['read'],
      context.now.toISOString(),
    )
    const bytes = await tx.evidence.readCaptureBytes(scope, capture.id, context.now.toISOString())
    if (!bytes || bytes.byteLength !== capture.capture.byteLength)
      throw new PlatformError('EVIDENCE_UNAVAILABLE')
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const sourceHash = await this.deps.hasher.sha256Hex(text)
    if (sourceHash !== capture.capture.rawBytesHash) throw new PlatformError('INTEGRITY_VIOLATION')
    let json: unknown
    try {
      json = JSON.parse(text.startsWith('\uFEFF') ? text.slice(1) : text)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const declaration = parseRegisteredSupplyChainScenario(json)
    const sourceRef: EnterpriseEvidenceRef = {
      ...scope,
      dataType: evidence.provenance.sourceKind,
      revisionId: id,
      applicabilityRevisionId: declaration.applicabilityRevisionId,
    }
    await requireEvidenceReferenceAccess(
      tx,
      context,
      decision,
      [sourceRef],
      evidenceTargets(decision.targets),
      purpose,
    )
    let binding: Awaited<ReturnType<typeof tx.evidence.readFixedEvidenceBinding>> = null
    for (const target of decision.targets) {
      if (target.type !== 'service') continue
      binding = await tx.evidence.readFixedEvidenceBinding(
        scope,
        id,
        declaration.applicabilityRevisionId,
        target.serviceRevisionId,
      )
      if (binding) break
    }
    if (
      !binding ||
      binding.applicability.status !== 'exact' ||
      binding.evidence.payloadHash !== evidence.payloadHash ||
      binding.capture.payloadHash !== capture.payloadHash ||
      binding.applicability.target.type !== 'business_service'
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return {
      evidence,
      declaration,
      sourceRef,
      sourceHash,
      serviceId: binding.applicability.target.entityId,
    }
  }
}
