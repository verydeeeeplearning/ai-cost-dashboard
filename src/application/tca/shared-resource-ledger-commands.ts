import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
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
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { reconcileSharedResourceAllocation } from '@/domain/tca/shared-resource-allocation'
import {
  readFixedSharedResourceAllocation,
  sharedResourceReferences,
  materializeSharedResourceCostLine,
  verifySharedResourceCostLine,
} from './shared-resource-allocation-source'

export interface SharedResourceLedgerSelection {
  readonly scope: EnterpriseScope
  readonly allocationRevisionId: string
  readonly boundaryRevisionId: string
}
export interface SharedResourceLedgerDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}
export class SharedResourceLedgerCommands {
  constructor(private readonly d: SharedResourceLedgerDependencies) {}
  private request(c: RequestContext, scope: EnterpriseScope) {
    return {
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
  }
  private async prepare(
    c: RequestContext,
    input: SharedResourceLedgerSelection,
    tx: EnterpriseReadPorts,
  ) {
    assertEnterpriseScope(input.scope)
    const actor = await tx.currentAccess.requireReadAccess(this.request(c, input.scope))
    const fixed = await readFixedSharedResourceAllocation(
      tx,
      input.scope,
      input.allocationRevisionId,
    )
    const boundary = await tx.costLedgers.getBoundaryRevision(input.scope, input.boundaryRevisionId)
    if (!fixed || !boundary) throw new PlatformError('NOT_FOUND')
    const references = sharedResourceReferences(fixed)
    await tx.currentAccess.requireReadAccess({ ...this.request(c, input.scope), references })
    const metadata = {
      id: this.d.ids.next(),
      entityId: this.d.ids.next(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: c.now.toISOString(),
      createdBy: actor.userId,
    }
    const line = await materializeSharedResourceCostLine(fixed, boundary, metadata, this.d.hasher)
    const value: CostLedgerRevision = {
      ...input.scope,
      ...metadata,
      id: this.d.ids.next(),
      entityId: this.d.ids.next(),
      boundaryRevisionId: boundary.id,
      lines: [line],
    }
    const revision = { ...value, payloadHash: await enterpriseRevisionHash(value, this.d.hasher) }
    const fingerprint = await this.d.hasher.sha256Hex(
      canonicalJson({
        policy: 'shared-resource-allocation/v1',
        scope: input.scope,
        boundary: { id: boundary.id, hash: boundary.payloadHash },
        pool: { id: fixed.pool.id, hash: fixed.pool.payloadHash },
        allocation: { id: fixed.allocation.id, hash: fixed.allocation.payloadHash },
        services: fixed.services.map((s) => ({ id: s.id, hash: s.payloadHash })),
      }),
    )
    return {
      actor,
      references,
      boundary,
      revision,
      allocation: reconcileSharedResourceAllocation(fixed),
      total: evaluateCostLedger(boundary, revision),
      previewFingerprint: fingerprint,
    }
  }
  async preview(c: RequestContext, input: SharedResourceLedgerSelection) {
    const result = await this.d.unitOfWork.readSnapshot((tx) => this.prepare(c, input, tx))
    await this.d.currentAccess.requireReadAccess({
      ...this.request(c, input.scope),
      references: result.references,
    })
    return {
      boundary: result.boundary,
      lines: result.revision.lines,
      allocation: result.allocation,
      total: result.total,
      previewFingerprint: result.previewFingerprint,
    }
  }
  async authorizeReplay(
    c: RequestContext,
    input: SharedResourceLedgerSelection,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    const result = await this.prepare(c, input, tx)
    await tx.currentAccess.requireWriteAccess({
      ...this.request(c, input.scope),
      action: 'enterprise.write',
      references: result.references,
    })
  }
  async save(
    c: RequestContext,
    input: SharedResourceLedgerSelection & { readonly previewFingerprint: string },
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    await tx.currentAccess.requireWriteAccess({
      ...this.request(c, input.scope),
      action: 'enterprise.write',
    })
    const result = await this.prepare(c, input, tx)
    const actor = await tx.currentAccess.requireWriteAccess({
      ...this.request(c, input.scope),
      action: 'enterprise.write',
      references: result.references,
    })
    if (input.previewFingerprint !== result.previewFingerprint)
      throw new PlatformError('STALE_REVISION')
    const { revision } = result
    await tx.costLedgers.insertLedger({
      ...input.scope,
      id: revision.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: actor.userId,
    })
    for (const line of revision.lines) await tx.costLedgers.insertCostLineRevision(line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(input.scope, {
        revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    try {
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.cost_ledger_revised',
          targetId: revision.entityId,
          beforeRevisionId: null,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: 1,
            dataMode: input.scope.dataMode,
            boundaryRevisionId: result.boundary.id,
            lineCount: revision.lines.length,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return {
      ...input.scope,
      ledgerId: revision.entityId,
      generation: 1,
      boundary: result.boundary,
      revision,
      allocation: result.allocation,
      total: result.total,
      previewFingerprint: result.previewFingerprint,
    }
  }
  async read(c: RequestContext, scope: EnterpriseScope, ledgerRevisionId: string) {
    const result = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(c, scope))
      const revision = await tx.costLedgers.getLedgerRevision(scope, ledgerRevisionId)
      if (!revision) throw new PlatformError('NOT_FOUND')
      const boundary = await tx.costLedgers.getBoundaryRevision(scope, revision.boundaryRevisionId)
      if (!boundary || revision.lines.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const fixed = await verifySharedResourceCostLine(
        tx,
        boundary,
        revision.lines[0]!,
        this.d.hasher,
      )
      const references = sharedResourceReferences(fixed)
      await tx.currentAccess.requireReadAccess({ ...this.request(c, scope), references })
      return {
        revision,
        boundary,
        allocation: reconcileSharedResourceAllocation(fixed),
        total: evaluateCostLedger(boundary, revision),
        references,
      }
    })
    await this.d.currentAccess.requireReadAccess({
      ...this.request(c, scope),
      references: result.references,
    })
    return {
      revision: result.revision,
      boundary: result.boundary,
      allocation: result.allocation,
      total: result.total,
    }
  }
}
