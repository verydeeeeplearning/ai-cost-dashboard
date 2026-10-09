import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { requireEvidenceReferenceAccess } from '@/application/enterprise/evidence-reference-access'
import {
  assertEnterpriseWriterEnabled,
  type EnterpriseCapabilities,
} from '@/application/enterprise/capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { SupportChargePolicy } from '@/domain/tca/support-charge'
import {
  assertSupportChargePolicyRevision,
  type SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { projectSupportCharge } from './project-support-charge'
import { requireTcaEvidenceAccess, enterpriseDataKindForSource } from './evidence-access'
import { readAccessibleTcaSupportBindings } from './support-charge-access'
import { readTcaProjectionBindings } from './fixed-projections'

export interface SupportPolicyFields {
  readonly boundaryRevisionId: string
  readonly name: string
  readonly policy: SupportChargePolicy
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly assumptions: readonly string[]
}
export interface SupportChargeSelection {
  readonly scope: EnterpriseScope
  readonly ledgerRevisionId: string
  readonly expectedLedgerGeneration: number
  readonly policyRevisionId: string
  readonly baseLineRevisionIds: readonly string[]
  readonly cashDate: string | null
}
export interface SupportChargeDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}
export class SupportChargeCommands {
  constructor(private readonly d: SupportChargeDependencies) {}
  private request(
    c: RequestContext,
    scope: EnterpriseScope,
    action: 'enterprise.read' | 'enterprise.write',
    references: readonly EnterpriseDataReference[] = [],
  ) {
    return { actor: c.actor, organizationId: scope.organizationId, action, references }
  }
  private enabled(scope: EnterpriseScope) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    if (scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  private repository(tx: EnterpriseReadPorts) {
    if (!tx.supportCharges) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    return tx.supportCharges
  }
  private async policyAccess(
    c: RequestContext,
    scope: EnterpriseScope,
    fields: SupportPolicyFields,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    const references: EnterpriseDataReference[] = fields.evidence
      .filter((ref) => ref.scope === 'organization')
      .map((ref) => ({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: enterpriseDataKindForSource(ref.dataType),
      }))
    const actor = await tx.currentAccess.requireReadAccess(
      this.request(c, scope, 'enterprise.read', references),
    )
    const boundary = await tx.costLedgers.getBoundaryRevision(scope, fields.boundaryRevisionId)
    if (!boundary) throw new PlatformError('NOT_FOUND')
    if (boundary.target.type === 'project') {
      references.push({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'project',
      })
      await tx.currentAccess.requireReadAccess(
        this.request(c, scope, 'enterprise.read', references),
      )
    }
    await requireEvidenceReferenceAccess(
      tx,
      c,
      scope,
      fields.evidence,
      boundary.target.type === 'service'
        ? [
            {
              type: 'business_service',
              entityId: boundary.target.serviceId,
              revisionId: boundary.target.serviceRevisionId,
            },
          ]
        : [],
      purpose,
    )
    if (fields.policy.currency !== boundary.reportingCurrency)
      throw new PlatformError('VALIDATION_FAILED')
    return { actor, references, boundary }
  }
  async authorizePolicyReplay(
    c: RequestContext,
    scope: EnterpriseScope,
    fields: SupportPolicyFields,
    tx: EnterpriseTransactionalPorts,
  ) {
    this.enabled(scope)
    const fixed = await this.policyAccess(c, scope, fields, tx, 'process')
    return tx.currentAccess.requireWriteAccess(
      this.request(c, scope, 'enterprise.write', fixed.references),
    )
  }
  async savePolicy(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: SupportPolicyFields
      readonly entityId?: string
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
    tx: EnterpriseTransactionalPorts,
  ) {
    const actor = await this.authorizePolicyReplay(c, input.scope, input.fields, tx)
    if (!tx.supportCharges) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (!input.entityId && (input.expectedRevisionId !== null || input.expectedGeneration !== 0))
      throw new PlatformError('VALIDATION_FAILED')
    const entityId = input.entityId ?? this.d.ids.next()
    const value: SupportChargePolicyRevision = {
      ...input.scope,
      boundaryRevisionId: input.fields.boundaryRevisionId,
      name: input.fields.name,
      policy: input.fields.policy,
      evidence: input.fields.evidence,
      assumptions: input.fields.assumptions,
      id: this.d.ids.next(),
      entityId,
      revisionNo: input.expectedGeneration + 1,
      parentRevisionId: input.expectedRevisionId,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: actor.userId,
      createdAt: c.now.toISOString(),
    }
    assertSupportChargePolicyRevision(value)
    const revision = { ...value, payloadHash: await enterpriseRevisionHash(value, this.d.hasher) }
    if (!input.entityId)
      await tx.supportCharges.insertPolicy({
        ...input.scope,
        id: entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: revision.createdAt,
        updatedAt: revision.createdAt,
        createdBy: actor.userId,
      })
    if (
      !(await tx.supportCharges.savePolicyRevision({
        revision,
        expectedRevisionId: input.expectedRevisionId,
        expectedGeneration: input.expectedGeneration,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    try {
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.support_policy_revised',
          targetId: entityId,
          beforeRevisionId: input.expectedRevisionId,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: revision.revisionNo,
            dataMode: revision.dataMode,
            boundaryRevisionId: revision.boundaryRevisionId,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return {
      policy: await tx.supportCharges.getPolicy(input.scope, entityId),
      revision,
      syntheticDependency: true as const,
    }
  }
  async readPolicy(
    c: RequestContext,
    scope: EnterpriseScope,
    entityId: string,
    revisionId?: string,
  ) {
    const result = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(c, scope, 'enterprise.read'))
      const repo = this.repository(tx)
      const policy = await repo.getPolicy(scope, entityId)
      if (!policy || !policy.currentRevisionId) throw new PlatformError('NOT_FOUND')
      const revision = await repo.getPolicyRevision(scope, revisionId ?? policy.currentRevisionId)
      if (!revision || revision.entityId !== entityId) throw new PlatformError('NOT_FOUND')
      const access = await this.policyAccess(c, scope, revision, tx, 'read')
      return { policy, revision, references: access.references }
    })
    await this.d.currentAccess.requireReadAccess(
      this.request(c, scope, 'enterprise.read', result.references),
    )
    await this.d.unitOfWork.readSnapshot((tx) =>
      this.policyAccess(c, scope, result.revision, tx, 'read'),
    )
    return {
      policy: result.policy,
      revision: result.revision,
      syntheticDependency:
        scope.dataMode === 'demo' || result.revision.policy.rateBasis === 'declared_assumption',
    }
  }
  private async prepare(
    c: RequestContext,
    input: SupportChargeSelection,
    tx: EnterpriseReadPorts,
    checkHead = true,
  ) {
    const repo = this.repository(tx)
    const ledger = await tx.costLedgers.getLedgerRevision(input.scope, input.ledgerRevisionId)
    const policy = await repo.getPolicyRevision(input.scope, input.policyRevisionId)
    if (!ledger || !policy) throw new PlatformError('NOT_FOUND')
    const fixed = await this.policyAccess(c, input.scope, policy, tx, 'process')
    if (ledger.boundaryRevisionId !== fixed.boundary.id)
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const owner = await tx.costLedgers.getLedger(input.scope, ledger.entityId)
    if (!owner) throw new PlatformError('NOT_FOUND')
    if (
      checkHead &&
      (owner.currentRevisionId !== ledger.id || owner.generation !== input.expectedLedgerGeneration)
    )
      throw new PlatformError('STALE_REVISION')
    await requireTcaEvidenceAccess(tx, c, fixed.boundary, ledger.lines, 'process')
    const dependencies = await readAccessibleTcaSupportBindings(
      tx,
      c,
      ledger.lines,
      'process',
      this.d.hasher,
    )
    if (
      ledger.lines.some((line) => line.sourceProjection !== undefined) &&
      !tx.legacyPlanProjections
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const projections = tx.legacyPlanProjections
      ? await readTcaProjectionBindings(tx.legacyPlanProjections, ledger.lines)
      : []
    for (const p of new Map(
      projections.map((binding) => [binding.projection.id, binding.projection]),
    ).values()) {
      const references = await tx.legacyPlanProjections!.requiredAccessReferences(p)
      fixed.references.push(...references)
      await tx.currentAccess.requireReadAccess(
        this.request(c, input.scope, 'enterprise.read', references),
      )
      await tx.legacyPlanProjections!.requireCurrentProcessing(p, fixed.actor.userId)
    }
    const calculationDependencies = dependencies
      .filter((fixed) => ledger.lines.some((line) => line.id === fixed.outputLine.id))
      .map((fixed) => fixed.calculation)
    const projected = await projectSupportCharge(
      {
        boundary: fixed.boundary,
        ledger,
        policy,
        baseLineRevisionIds: input.baseLineRevisionIds,
        dependencies: calculationDependencies,
        metadata: {
          calculationId: this.d.ids.next(),
          lineId: this.d.ids.next(),
          entityId: this.d.ids.next(),
          economicEventId: this.d.ids.next(),
          createdBy: fixed.actor.userId,
          createdAt: c.now.toISOString(),
          cashDate: input.cashDate,
        },
      },
      this.d.hasher,
    )
    const previewFingerprint = await this.d.hasher.sha256Hex(
      canonicalJson({
        scope: input.scope,
        boundary: projected.calculation.boundary,
        sourceLedger: projected.calculation.sourceLedger,
        policy: projected.calculation.policy,
        baseLines: projected.calculation.baseLines,
        dependencies: projected.calculation.dependencyCalculations,
        expectedLedgerGeneration: input.expectedLedgerGeneration,
        cashDate: input.cashDate,
        result: projected.calculation.result,
      }),
    )
    return { ...fixed, ledger, policy, owner, ...projected, previewFingerprint }
  }
  async preview(c: RequestContext, input: SupportChargeSelection) {
    const fixed = await this.d.unitOfWork.readSnapshot((tx) => this.prepare(c, input, tx))
    await this.d.currentAccess.requireReadAccess(
      this.request(c, input.scope, 'enterprise.read', fixed.references),
    )
    await this.d.unitOfWork.readSnapshot((tx) => this.prepare(c, input, tx))
    return {
      calculation: fixed.calculation,
      line: fixed.line,
      previewFingerprint: fixed.previewFingerprint,
      syntheticDependency: true as const,
    }
  }
  async authorizeReplay(
    c: RequestContext,
    input: SupportChargeSelection,
    tx: EnterpriseTransactionalPorts,
  ) {
    this.enabled(input.scope)
    const fixed = await this.prepare(c, input, tx, false)
    return tx.currentAccess.requireWriteAccess(
      this.request(c, input.scope, 'enterprise.write', fixed.references),
    )
  }
  async save(
    c: RequestContext,
    input: SupportChargeSelection & { readonly previewFingerprint: string },
    tx: EnterpriseTransactionalPorts,
  ) {
    const actor = await this.authorizeReplay(c, input, tx)
    if (!tx.supportCharges) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const fixed = await this.prepare(c, input, tx)
    if (fixed.previewFingerprint !== input.previewFingerprint)
      throw new PlatformError('STALE_REVISION')
    const raw: CostLedgerRevision = {
      ...fixed.ledger,
      id: this.d.ids.next(),
      revisionNo: fixed.owner.generation + 1,
      parentRevisionId: fixed.ledger.id,
      createdBy: actor.userId,
      createdAt: c.now.toISOString(),
      lines: [...fixed.ledger.lines, fixed.line],
      payloadHash: '0'.repeat(64),
    }
    const revision = { ...raw, payloadHash: await enterpriseRevisionHash(raw, this.d.hasher) }
    await tx.supportCharges.insertCalculation(fixed.calculation, fixed.line)
    await tx.costLedgers.insertCostLineRevision(fixed.line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(input.scope, {
        revision,
        expectedRevisionId: fixed.ledger.id,
        expectedGeneration: input.expectedLedgerGeneration,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    try {
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.support_charge_recorded',
          targetId: fixed.calculation.id,
          afterRevisionId: fixed.calculation.id,
          details: {
            calculationId: fixed.calculation.id,
            policyRevisionId: fixed.policy.id,
            sourceLedgerRevisionId: fixed.ledger.id,
            lineRevisionId: fixed.line.id,
            dataMode: input.scope.dataMode,
            formulaVersion: 'support-charge/1',
          },
        },
        tx.audit,
      )
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.cost_ledger_revised',
          targetId: revision.entityId,
          beforeRevisionId: revision.parentRevisionId,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: revision.revisionNo,
            dataMode: revision.dataMode,
            boundaryRevisionId: revision.boundaryRevisionId,
            lineCount: revision.lines.length,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return {
      calculation: fixed.calculation,
      line: fixed.line,
      ledger: await tx.costLedgers.getLedger(input.scope, revision.entityId),
      revision,
      total: evaluateCostLedger(fixed.boundary, revision),
      syntheticDependency: true as const,
    }
  }
  async read(c: RequestContext, scope: EnterpriseScope, calculationId: string) {
    const project = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess(this.request(c, scope, 'enterprise.read'))
      const calculation = await this.repository(tx).getCalculation(scope, calculationId)
      if (!calculation) throw new PlatformError('NOT_FOUND')
      const line = await tx.costLedgers.getCostLineRevision(scope, calculation.outputLine.id)
      if (!line) throw new PlatformError('INTEGRITY_VIOLATION')
      await readAccessibleTcaSupportBindings(tx, c, [line], 'read', this.d.hasher)
      const policy = await this.repository(tx).getPolicyRevision(scope, calculation.policy.id)
      if (!policy) throw new PlatformError('INTEGRITY_VIOLATION')
      await this.policyAccess(c, scope, policy, tx, 'read')
      return { calculation, line, policy, syntheticDependency: line.provenance.syntheticDependency }
    }
    const result = await this.d.unitOfWork.readSnapshot(project)
    await this.d.currentAccess.requireReadAccess(this.request(c, scope, 'enterprise.read'))
    await this.d.unitOfWork.readSnapshot(project)
    return result
  }
}
