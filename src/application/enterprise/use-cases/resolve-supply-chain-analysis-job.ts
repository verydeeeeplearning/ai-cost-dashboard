import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { WorkloadResultBinding } from '@/domain/enterprise/workload-result-binding'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import {
  createSupplyChainComparison,
  type SupplyChainComparisonInput,
} from '../supply-chain-comparison'
import {
  createSupplyChainDraftInput,
  hydrateSupplyChainInput,
  serializeSupplyChainInput,
} from '../supply-chain-draft'
import {
  resolveRegisteredWorkloadResult,
  type ResolvedRegisteredWorkloadResult,
} from '../registered-workload-result'
import { enterpriseRevisionHash } from '../revision-hash'
import type { SupplyChainComparisonHydrator } from '../ports/supply-chain-comparison-hydrator'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnqueueSupplyChainAnalysisInput } from '../ports/decision-analysis-executor'
import type { DecisionCase, DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { verifyFixedWorkloadResultPackets } from '../verify-fixed-workload-result-packets'

export class ResolveSupplyChainAnalysisJob {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly decisions: {
        loadDraftInSnapshot(
          context: RequestContext,
          input: {
            readonly scope: EnterpriseScope
            readonly caseId: string
            readonly caseRevisionId: string
          },
          tx: EnterpriseReadPorts,
          purpose: 'read' | 'process',
        ): Promise<{
          readonly identity: DecisionCase
          readonly revision: DecisionCaseRevision
          readonly alternatives: readonly AlternativeRevision[]
        }>
      }
      readonly engineArtifactHash: string
      readonly hydrator?: SupplyChainComparisonHydrator
    },
  ) {}
  private async measurementAccess(
    context: RequestContext,
    scope: EnterpriseScope,
    alternatives: readonly AlternativeRevision[],
    tx: EnterpriseReadPorts,
  ) {
    if (
      alternatives.some(
        (v) => v.requirementRevisionId !== null || v.outcomeDefinitionRevisionId !== null,
      )
    )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references: [
          { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
        ],
      })
  }
  private async base(
    context: RequestContext,
    selection: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly caseRevisionId: string
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    const loaded = await this.deps.decisions.loadDraftInSnapshot(context, selection, tx, purpose)
    await this.measurementAccess(context, selection.scope, loaded.alternatives, tx)
    if (
      purpose === 'process' &&
      (loaded.identity.archivedAt !== null ||
        loaded.identity.currentRevisionId !== selection.caseRevisionId)
    )
      throw new PlatformError('STALE_REVISION')
    const hasher = this.deps.hasher
    if ((await enterpriseRevisionHash(loaded.revision, hasher)) !== loaded.revision.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const registeredResults: SupplyChainComparisonInput['registeredResults'][number][] = []
    for (const alternative of loaded.alternatives) {
      if (
        (await enterpriseRevisionHash(
          serializeSupplyChainInput({
            contractVersion: 'token-supply-chain/1',
            caseRevision: loaded.revision,
            alternatives: [alternative],
            evidence: [],
            publicEvidence: [],
            observationCosts: [],
            registeredResults: [],
            capacity: null,
            contractCash: null,
          }).alternatives[0]!,
          hasher,
        )) !== alternative.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const definition = alternative.outcomeDefinitionRevisionId
        ? await tx.measurements.getOutcomeDefinition(
            selection.scope,
            alternative.outcomeDefinitionRevisionId,
          )
        : null
      const requirement = alternative.requirementRevisionId
        ? await tx.measurements.getRequirement(selection.scope, alternative.requirementRevisionId)
        : null
      for (const fixed of [definition, requirement])
        if (fixed) {
          assertSameEnterpriseScope(selection.scope, fixed)
          if ((await enterpriseRevisionHash(fixed, hasher)) !== fixed.payloadHash)
            throw new PlatformError('INTEGRITY_VIOLATION')
        }
      if (
        (alternative.outcomeDefinitionRevisionId && !definition) ||
        (alternative.requirementRevisionId && !requirement)
      )
        throw new PlatformError('NOT_FOUND')
      const bindings = alternative.workloadResultBindings ?? []
      if (bindings.length !== 1 || !definition || !requirement) continue
      const binding = bindings[0]!
      if (
        binding.definitionHash !== definition.payloadHash ||
        binding.requirementHash !== requirement.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const resolved = await this.resolve(context, selection.scope, binding, tx)
      if (!resolved) continue
      const packet = await resolveRegisteredWorkloadResult(hasher, {
        ...selection,
        definition,
        requirement,
        target: binding.target,
        resolved,
        at: context.now.toISOString(),
      })
      if (
        packet.binding &&
        (packet.binding.sourceHash !== binding.sourceHash ||
          packet.binding.metadataHash !== binding.metadataHash ||
          packet.binding.result.payloadHash !== binding.result.payloadHash ||
          packet.binding.applicability !== binding.applicability)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      registeredResults.push({
        alternativeRevisionId: alternative.id,
        packet: { ...packet, binding: packet.binding ? binding : null },
      })
    }
    return {
      contractVersion: 'token-supply-chain/1',
      caseRevision: loaded.revision,
      alternatives: loaded.alternatives,
      evidence: [],
      publicEvidence: [],
      observationCosts: [],
      registeredResults,
      capacity: null,
      contractCash: null,
    } satisfies SupplyChainComparisonInput
  }
  private async resolve(
    context: RequestContext,
    scope: EnterpriseScope,
    binding: WorkloadResultBinding,
    tx: EnterpriseReadPorts,
  ): Promise<ResolvedRegisteredWorkloadResult | null> {
    const control = await tx.evidence.getSourceControl(
      binding.sourceContext,
      binding.sourceRevisionId,
    )
    if (!control?.currentStateRevisionId) return null
    const currentRights = await tx.evidence.requireCurrentRights(
      binding.sourceContext,
      binding.sourceRevisionId,
      ['read', 'process', 'internal_report'],
      context.now.toISOString(),
    )
    const access = {
      currentRights,
      currentSourceState: control.state,
      sourceStateRevisionId: control.currentStateRevisionId,
    }
    if (binding.result.kind === 'dataset') {
      const dataset = await tx.measurements.getDatasetRevision(scope, binding.result.revisionId)
      const sourceImport = dataset
        ? await tx.measurements.getImport(scope, dataset.sourceImportId)
        : null
      if (!dataset || !sourceImport) throw new PlatformError('NOT_FOUND')
      return { ...access, kind: 'dataset', dataset, sourceImport }
    }
    if (binding.result.kind === 'fact') {
      const key = binding.result
      const captured = await tx.facts?.getFact(scope, key.sourceId, {
        sourceRecordKey: key.sourceRecordKey,
        sourceRevision: key.sourceRevision,
      })
      if (!captured || captured.id !== key.revisionId) throw new PlatformError('NOT_FOUND')
      return {
        ...access,
        kind: 'fact',
        capturedId: captured.id,
        fact: captured.fact,
        sourceRevisionId: binding.sourceRevisionId,
      }
    }
    const evidence = await tx.evidence.getEvidence(binding.sourceContext, binding.result.revisionId)
    if (!evidence) throw new PlatformError('NOT_FOUND')
    return { ...access, kind: 'evidence', evidence }
  }
  async prepare(
    context: RequestContext,
    input: EnqueueSupplyChainAnalysisInput,
  ): Promise<DecisionSupplyChainDraftInput> {
    const hydrated = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const base = await this.base(
        context,
        { scope: input.scope, caseId: input.caseId, caseRevisionId: input.expectedCaseRevisionId },
        tx,
        'process',
      )
      if (base.caseRevision.costBasis !== input.expectedCostBasis)
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      let scenarioIds = input.scenarioIds ?? []
      if (input.scenarioIds === undefined && tx.analysisJobs && tx.workflow) {
        const id = await tx.analysisJobs.latest(input.scope, {
          caseId: input.caseId,
          caseRevisionId: input.expectedCaseRevisionId,
          evaluationRunId: null,
          analysisKind: 'supply_chain_comparison',
        })
        const identity = id ? await tx.workflow.getById(input.scope, id) : null
        const revision = identity?.currentRevisionId
          ? await tx.workflow.getRevision(input.scope, identity.currentRevisionId)
          : null
        if (
          revision?.kind === 'analysis_job' &&
          revision.schemaVersion === 2 &&
          revision.fields.input.analysisKind === 'supply_chain_comparison' &&
          revision.caseRevisionId === input.expectedCaseRevisionId &&
          revision.fields.input.caseId === input.caseId &&
          revision.fields.input.caseRevisionId === input.expectedCaseRevisionId &&
          revision.fields.input.engineArtifactHash === this.deps.engineArtifactHash &&
          revision.fields.input.canonicalInput.caseRevision.costBasis === input.expectedCostBasis
        )
          scenarioIds = revision.fields.input.scenarioIds
      }
      if (scenarioIds.length && !this.deps.hydrator) throw new PlatformError('VALIDATION_REQUIRED')
      const full = this.deps.hydrator
        ? await this.deps.hydrator.prepare(context, base, tx, { scenarioIds })
        : base
      if (
        canonicalJson(full.caseRevision) !== canonicalJson(base.caseRevision) ||
        canonicalJson(serializeSupplyChainInput(full).alternatives) !==
          canonicalJson(serializeSupplyChainInput(base).alternatives) ||
        canonicalJson(full.registeredResults) !== canonicalJson(base.registeredResults)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { full, scenarioIds }
    })
    return createSupplyChainDraftInput(this.deps.hasher, hydrated.full, {
      engineArtifactHash: this.deps.engineArtifactHash,
      scenarioIds: hydrated.scenarioIds,
      scenarioSelection: input.scenarioIds === undefined ? 'automatic' : 'explicit',
    })
  }
  async requireAccess(
    context: RequestContext,
    fixed: DecisionSupplyChainDraftInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    return this.sourceAccess(context, fixed, tx, purpose, false)
  }
  private async sourceAccess(
    context: RequestContext,
    fixed: DecisionSupplyChainDraftInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    allowHistoricalCase: boolean,
  ) {
    if (fixed.engineArtifactHash !== this.deps.engineArtifactHash)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const base = await this.deps.decisions.loadDraftInSnapshot(
      context,
      { scope: fixed, caseId: fixed.caseId, caseRevisionId: fixed.caseRevisionId },
      tx,
      purpose,
    )
    await this.measurementAccess(context, fixed, base.alternatives, tx)
    if (
      purpose === 'process' &&
      !allowHistoricalCase &&
      (base.identity.archivedAt !== null ||
        base.identity.currentRevisionId !== fixed.caseRevisionId)
    )
      throw new PlatformError('STALE_REVISION')
    const actual = serializeSupplyChainInput({
      ...hydrateSupplyChainInput(fixed.canonicalInput),
      caseRevision: base.revision,
      alternatives: base.alternatives,
    })
    if (
      canonicalJson(actual.caseRevision) !== canonicalJson(fixed.canonicalInput.caseRevision) ||
      canonicalJson(actual.alternatives) !== canonicalJson(fixed.canonicalInput.alternatives)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (purpose === 'process')
      for (const alternative of base.alternatives)
        for (const binding of alternative.workloadResultBindings ?? []) {
          const control = await tx.evidence.getSourceControl(
            binding.sourceContext,
            binding.sourceRevisionId,
          )
          if (!control || control.state !== 'available')
            throw new PlatformError('VALIDATION_BLOCKED')
        }
    await verifyFixedWorkloadResultPackets(tx, context, fixed, purpose, this.deps.hasher)
    if (this.deps.hydrator) await this.deps.hydrator.requireAccess(context, fixed, tx, purpose)
    else if (
      fixed.canonicalInput.publicEvidence.length ||
      fixed.canonicalInput.observationCosts.length ||
      fixed.canonicalInput.capacity ||
      fixed.canonicalInput.contractCash
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  async execute(context: RequestContext, fixed: DecisionSupplyChainDraftInput) {
    await this.deps.unitOfWork.readSnapshot((tx) =>
      this.requireAccess(context, fixed, tx, 'process'),
    )
    const document = await createSupplyChainComparison(
      this.deps.hasher,
      hydrateSupplyChainInput(fixed.canonicalInput),
    )
    if (document.sourceManifestHash !== fixed.sourceManifestHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { analysisKind: 'supply_chain_comparison' as const, document }
  }
  /** 선택 사건의 과거 head를 대사하되 현재 원천 process 권리를 계속 확인합니다. */
  async requireStoredEvaluationAccess(
    context: RequestContext,
    fixed: DecisionSupplyChainDraftInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    return this.sourceAccess(context, fixed, tx, purpose, true)
  }
}
