import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type {
  WorkloadResultBinding,
  RegisteredWorkloadResultPacket,
} from '@/domain/enterprise/workload-result-binding'
import { assertSameEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import { requireWorkloadResultBindingAccess } from './workload-result-binding-access'
import {
  resolveRegisteredWorkloadResult,
  type ResolvedRegisteredWorkloadResult,
} from './registered-workload-result'
import { enterpriseRevisionHash } from './revision-hash'

/** 현재 권리와 당시 계산의 고정 근거를 구분하고 저장 packet 원값을 실제 등록 자료와 대사합니다. */
export async function verifyFixedWorkloadResultPackets(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  fixed: DecisionSupplyChainDraftInput,
  purpose: 'read' | 'process',
  hasher: Hasher,
): Promise<void> {
  const reproduced = new Map<string, Promise<RegisteredWorkloadResultPacket>>()
  for (const row of fixed.canonicalInput.registeredResults) {
    const binding = row.packet.binding
    if (!binding) {
      if (
        row.packet.counts !== null ||
        row.packet.metadata !== null ||
        row.packet.quality.status !== 'unknown' ||
        row.packet.checks.some((v) => v.state !== 'unknown')
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      continue
    }
    const alternative = fixed.canonicalInput.alternatives.find(
      (v) => v.id === row.alternativeRevisionId,
    )
    if (
      !alternative ||
      !alternative.workloadResultBindings?.some((v) => canonicalJson(v) === canonicalJson(binding))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await requireWorkloadResultBindingAccess(tx, context, fixed, [binding], purpose, hasher)
    const key = canonicalJson(binding)
    let packet = reproduced.get(key)
    if (!packet) {
      packet = readFixedRegisteredWorkloadResult(tx, context, fixed, binding, hasher)
      reproduced.set(key, packet)
    }
    if (canonicalJson(await packet) !== canonicalJson(row.packet))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export async function readFixedRegisteredWorkloadResult(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  scope: EnterpriseScope,
  binding: WorkloadResultBinding,
  hasher: Hasher,
): Promise<RegisteredWorkloadResultPacket> {
  await requireWorkloadResultBindingAccess(tx, context, scope, [binding], 'read', hasher)
  const now = context.now.toISOString()
  const current = await tx.evidence.requireCurrentRights(
    binding.sourceContext,
    binding.sourceRevisionId,
    ['read', 'internal_report'],
    now,
  )
  if (
    current.sourceRevisionId !== binding.sourceRevisionId ||
    !(['read', 'internal_report'] as const).every(
      (use) => decideEnterpriseSourceUse(current, use, now).allowed,
    )
  )
    throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  // 이 두 개정은 원수치 재현용입니다. 현재 actor·read/report/process 허용을 대신하지 않습니다.
  const rights = await tx.evidence.getRightsRevision(
    binding.sourceContext,
    binding.rightsRevisionId,
  )
  const state = await tx.evidence.getSourceState(
    binding.sourceContext,
    binding.sourceStateRevisionId,
  )
  if (
    !rights ||
    !state ||
    rights.id !== binding.rightsRevisionId ||
    state.id !== binding.sourceStateRevisionId ||
    rights.sourceRevisionId !== binding.sourceRevisionId ||
    state.sourceRevisionId !== binding.sourceRevisionId ||
    rights.payloadHash !== binding.rightsHash ||
    (await enterpriseRevisionHash(rights, hasher)) !== rights.payloadHash ||
    (await enterpriseRevisionHash(state, hasher)) !== state.payloadHash ||
    Date.parse(rights.createdAt) > Date.parse(binding.checkedAt) ||
    Date.parse(state.createdAt) > Date.parse(binding.checkedAt)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  assertSameEvidenceContext(state.context, binding.sourceContext)
  const definition = await tx.measurements.getOutcomeDefinition(scope, binding.definitionRevisionId)
  const requirement = await tx.measurements.getRequirement(scope, binding.requirementRevisionId)
  if (
    !definition ||
    !requirement ||
    definition.payloadHash !== binding.definitionHash ||
    requirement.payloadHash !== binding.requirementHash
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const access = {
    currentRights: rights,
    currentSourceState: state.state,
    sourceStateRevisionId: state.id,
  }
  let resolved: ResolvedRegisteredWorkloadResult
  if (binding.result.kind === 'dataset') {
    const dataset = await tx.measurements.getDatasetRevision(scope, binding.result.revisionId)
    const sourceImport = dataset
      ? await tx.measurements.getImport(scope, dataset.sourceImportId)
      : null
    if (!dataset || !sourceImport) throw new PlatformError('NOT_FOUND')
    resolved = { ...access, kind: 'dataset', dataset, sourceImport }
  } else if (binding.result.kind === 'fact') {
    const key = binding.result
    const captured = await tx.facts?.getFact(scope, key.sourceId, {
      sourceRecordKey: key.sourceRecordKey,
      sourceRevision: key.sourceRevision,
    })
    if (!captured || captured.id !== key.revisionId) throw new PlatformError('NOT_FOUND')
    resolved = {
      ...access,
      kind: 'fact',
      capturedId: captured.id,
      fact: captured.fact,
      sourceRevisionId: binding.sourceRevisionId,
    }
  } else {
    const evidence = await tx.evidence.getEvidence(binding.sourceContext, binding.result.revisionId)
    if (!evidence) throw new PlatformError('NOT_FOUND')
    resolved = { ...access, kind: 'evidence', evidence }
  }
  return resolveRegisteredWorkloadResult(hasher, {
    scope: { organizationId: scope.organizationId, dataMode: scope.dataMode },
    definition,
    requirement,
    target: binding.target,
    resolved,
    at: binding.checkedAt,
  })
}
