import type { SupplyChainComparisonHydrator } from './ports/supply-chain-comparison-hydrator'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { decisionFactDataReferences } from './decision-fact-access'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import type { SupplyChainPublicEvidenceValue } from './dtos/supply-chain-comparison'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { RegisteredSupplyChainScenarioResolver } from './registered-supply-chain-scenarios'

export class RegisteredSupplyChainComparisonHydrator implements SupplyChainComparisonHydrator {
  constructor(private readonly deps: { readonly hasher: Hasher }) {}
  private async publicValues(
    alternatives: readonly Pick<AlternativeRevision, 'publicEvidenceTransfer'>[],
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    const checkedSelections = new Set<string>()
    const values = new Map<string, SupplyChainPublicEvidenceValue>()
    for (const alternative of alternatives) {
      const fixed = alternative.publicEvidenceTransfer
      if (!fixed) continue
      if (!tx.registeredPublicSelections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const selectionHash = await this.deps.hasher.sha256Hex(canonicalJson(fixed.selection))
      if (selectionHash !== fixed.selectionHash) throw new PlatformError('INTEGRITY_VIOLATION')
      const key = canonicalJson([selectionHash, fixed.referenceManifestHash])
      if (checkedSelections.has(key)) continue
      const current = await tx.registeredPublicSelections.read(fixed.selection, purpose)
      if (
        current.referenceManifestHash !== fixed.referenceManifestHash ||
        canonicalJson(current.selection) !== canonicalJson(fixed.selection)
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      checkedSelections.add(key)
      for (const value of current.publicEvidence) {
        const previous = values.get(value.id)
        if (previous && canonicalJson(previous) !== canonicalJson(value))
          throw new PlatformError('INTEGRITY_VIOLATION')
        values.set(value.id, value)
      }
      if (values.size > 256) throw new PlatformError('QUOTA_EXCEEDED')
    }
    return [...values.values()].sort((a, b) => compareText(a.id, b.id))
  }
  prepare: SupplyChainComparisonHydrator['prepare'] = async (context, base, tx, selection) => {
    const publicEvidence = await this.publicValues(base.alternatives, tx, 'process')
    const scenarios = selection.scenarioIds.length
      ? await new RegisteredSupplyChainScenarioResolver(this.deps).prepare(
          context,
          base,
          tx,
          selection.scenarioIds,
        )
      : { capacity: null, contractCash: null }
    return { ...base, publicEvidence, ...scenarios }
  }
  requireAccess: SupplyChainComparisonHydrator['requireAccess'] = async (
    context,
    fixed,
    tx,
    purpose,
  ) => {
    if (purpose === 'internal_report') {
      await new RegisteredSupplyChainScenarioResolver(this.deps).requireReportAccess(
        context,
        fixed.canonicalInput,
        tx,
        fixed.scenarioIds,
      )
      return
    }
    const publicEvidence = await this.publicValues(fixed.canonicalInput.alternatives, tx, purpose)
    if (canonicalJson(publicEvidence) !== canonicalJson(fixed.canonicalInput.publicEvidence))
      throw new PlatformError('FINGERPRINT_CHANGED')
    if (fixed.scenarioIds.length) {
      const current = await new RegisteredSupplyChainScenarioResolver(this.deps).prepare(
        context,
        fixed.canonicalInput,
        tx,
        fixed.scenarioIds,
        purpose,
      )
      // 조회는 read 권리를 확인합니다. process 허용 여부가 달라져도 과거 원가를 재작성하지 않습니다.
      const sources = (values: typeof current.capacity) =>
        values?.map(({ scenarioId, alternativeRevisionId, sourceRef, sourceHash, evaluation }) => ({
          scenarioId,
          alternativeRevisionId,
          sourceRef,
          sourceHash,
          evaluation,
        })) ?? null
      if (
        canonicalJson(sources(current.capacity)) !==
        canonicalJson(sources(fixed.canonicalInput.capacity))
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (canonicalJson(current.evidence) !== canonicalJson(fixed.canonicalInput.evidence))
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (
        purpose === 'process' &&
        (canonicalJson(current.capacity) !== canonicalJson(fixed.canonicalInput.capacity) ||
          canonicalJson(current.contractCash) !== canonicalJson(fixed.canonicalInput.contractCash))
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    for (const row of fixed.canonicalInput.observationCosts) {
      assertSameEnterpriseScope(fixed, row.value.context)
      if (!tx.facts) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      for (const ref of row.value.sourceRefs) {
        const captured = await tx.facts.getFact(fixed, ref.sourceId, ref)
        if (!captured || captured.fact.payloadHash !== ref.payloadHash)
          throw new PlatformError('EVIDENCE_UNAVAILABLE')
        assertSameEnterpriseScope(fixed, captured.fact)
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: fixed.organizationId,
          action: purpose === 'process' ? 'enterprise.write' : 'enterprise.read',
          references: decisionFactDataReferences(fixed, [captured.fact.kind]),
        })
      }
    }
  }
}
