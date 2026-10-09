import { readLegacyServiceAllocation } from '@/domain/tca/legacy-service-allocation'
import { projectLegacyPlanServiceCostLines } from './project-legacy-plan-service-cost-lines'
import { readLegacyServiceBindings } from './legacy-service-mapping-access'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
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
import type { LegacyPlanPeriodMapping } from '@/domain/tca/legacy-plan-projection'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { ScenarioInput7 } from './documents'
import { TCA_POLICY_VERSION } from './documents'
import { buildLegacyPlanProjection } from './build-legacy-plan-projection'
import { projectLegacyPlanCostLines } from './project-legacy-plan-cost-lines'
export interface LegacyPlanLedgerSelection {
  readonly scope: EnterpriseScope
  readonly sourceRunId: string
  readonly selection: 'selected' | 'baseline'
  readonly boundaryRevisionId: string
  readonly periods: readonly LegacyPlanPeriodMapping[]
  readonly periodIds: readonly string[]
  readonly serviceBindingRevisionIds?: readonly string[]
}
export interface LegacyPlanLedgerDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}
export class LegacyPlanLedgerCommands {
  constructor(private readonly d: LegacyPlanLedgerDependencies) {}
  private request(c: RequestContext, s: EnterpriseScope) {
    return {
      actor: c.actor,
      organizationId: s.organizationId,
      action: 'enterprise.read' as const,
      references: [],
    }
  }
  private enabled(input: LegacyPlanLedgerSelection) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  private async prepare(
    c: RequestContext,
    input: LegacyPlanLedgerSelection,
    tx: EnterpriseReadPorts,
  ) {
    assertEnterpriseScope(input.scope)
    const actor = await tx.currentAccess.requireReadAccess(this.request(c, input.scope))
    if (!tx.legacyPlanReplay || !tx.legacyPlanProjections)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const fixed = await tx.legacyPlanReplay.read(
      input.scope,
      input.sourceRunId,
      input.selection,
      actor.userId,
    )
    if (!fixed) throw new PlatformError('NOT_FOUND')
    const boundary = await tx.costLedgers.getBoundaryRevision(input.scope, input.boundaryRevisionId)
    if (!boundary) throw new PlatformError('NOT_FOUND')
    const projection = await buildLegacyPlanProjection(
      fixed.source,
      fixed.replay,
      {
        id: this.d.ids.next(),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        periods: input.periods,
      },
      this.d.hasher,
    )
    const references = [...(await tx.legacyPlanProjections.requiredAccessReferences(projection))]
    await tx.currentAccess.requireReadAccess({ ...this.request(c, input.scope), references })
    await tx.legacyPlanProjections.requireCurrentProcessing(projection, actor.userId)
    for (const periodId of input.periodIds) {
      const p = input.periods.find((p) => p.periodId === periodId)
      if (
        !p ||
        Date.parse(p.servicePeriod.start) < Date.parse(boundary.period.start) ||
        Date.parse(p.servicePeriod.end) > Date.parse(boundary.period.end)
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    const fixedFx =
      boundary.fxPolicyRevisionId === null
        ? null
        : await tx.costLedgers.readFxReference?.(input.scope, boundary.fxPolicyRevisionId)
    const server = {
      uuid: () => this.d.ids.next(),
      createdBy: actor.userId,
      createdAt: c.now.toISOString(),
      hasher: this.d.hasher,
      fixedFx,
    }
    let lines
    if (boundary.target.type === 'service') {
      const ids = input.serviceBindingRevisionIds
      if (!ids?.length || new Set(ids).size !== ids.length)
        throw new PlatformError('VALIDATION_FAILED')
      const pins = []
      for (const id of ids) {
        const binding = await tx.services.getWorkloadBindingRevision(input.scope, id)
        if (!binding) throw new PlatformError('NOT_FOUND')
        pins.push({ revisionId: binding.id, hash: binding.payloadHash })
      }
      const mapping = await readLegacyServiceBindings(
        input.scope,
        pins,
        tx.services,
        tx.evidence,
        'process',
        c.now.toISOString(),
      )
      const workloads = new Set(
        projection.rows
          .filter((r) => input.periodIds.includes(r.source.periodId))
          .flatMap((r) => r.projectWorkloadIds),
      )
      if (
        mapping.bindings.length !== workloads.size ||
        mapping.bindings.some((b) => !workloads.has(b.projectWorkloadId))
      )
        throw new PlatformError('VALIDATION_FAILED')
      references.push(...mapping.references)
      lines = await projectLegacyPlanServiceCostLines(
        projection,
        boundary,
        input.periodIds,
        mapping.bindings,
        server,
      )
    } else {
      if (input.serviceBindingRevisionIds !== undefined)
        throw new PlatformError('VALIDATION_FAILED')
      lines = await projectLegacyPlanCostLines(projection, boundary, input.periodIds, server)
    }
    const value: CostLedgerRevision = {
      ...input.scope,
      id: this.d.ids.next(),
      entityId: this.d.ids.next(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: c.now.toISOString(),
      createdBy: actor.userId,
      boundaryRevisionId: boundary.id,
      lines,
    }
    const revision = { ...value, payloadHash: await enterpriseRevisionHash(value, this.d.hasher) }
    const total = evaluateCostLedger(boundary, revision)
    const {
      id: _id,
      createdAt: _time,
      createdBy: _actor,
      payloadHash: _hash,
      ...stable
    } = projection
    void _id
    void _time
    void _actor
    void _hash
    const fingerprint = await this.d.hasher.sha256Hex(
      canonicalJson(
        JSON.parse(
          JSON.stringify({
            projection: stable,
            boundary: { id: boundary.id, hash: boundary.payloadHash },
            periodIds: input.periodIds,
            fixedFx: fixedFx ?? null,
            ...(input.serviceBindingRevisionIds
              ? {
                  serviceMappings: lines.map((line) =>
                    line.tags.filter((tag) => tag.startsWith('legacy-service-')),
                  ),
                }
              : {}),
          }),
        ),
      ),
    )
    const scenario: ScenarioInput7 = {
      ...fixed.input,
      schemaVersion: 7,
      tca: {
        ...input.scope,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: revision.id,
        ledgerHash: revision.payloadHash,
        policyVersion: TCA_POLICY_VERSION,
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      },
    }
    return { actor, references, projection, boundary, revision, total, fingerprint, scenario }
  }
  async preview(c: RequestContext, input: LegacyPlanLedgerSelection) {
    const fixed = await this.d.unitOfWork.readSnapshot((tx) => this.prepare(c, input, tx))
    await this.d.currentAccess.requireReadAccess({
      ...this.request(c, input.scope),
      references: fixed.references,
    })
    await this.d.unitOfWork.readSnapshot(async (tx) => {
      if (!tx.legacyPlanProjections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      await tx.legacyPlanProjections.requireCurrentProcessing(fixed.projection, fixed.actor.userId)
      if (fixed.boundary.target.type === 'service') {
        const pins = [
          ...new Map(
            fixed.revision.lines
              .flatMap((line) => readLegacyServiceAllocation(line.tags)?.bindings ?? [])
              .map((pin) => [pin.revisionId, pin]),
          ).values(),
        ]
        const fresh = await readLegacyServiceBindings(
          input.scope,
          pins,
          tx.services,
          tx.evidence,
          'process',
          c.now.toISOString(),
        )
        await tx.currentAccess.requireReadAccess({
          ...this.request(c, input.scope),
          references: fresh.references,
        })
      }
    })
    return {
      projection: fixed.projection,
      boundary: fixed.boundary,
      lines: fixed.revision.lines,
      total: fixed.total,
      previewFingerprint: fixed.fingerprint,
      syntheticDependency: true as const,
    }
  }
  async authorizeReplay(
    c: RequestContext,
    input: LegacyPlanLedgerSelection,
    tx: EnterpriseTransactionalPorts,
  ) {
    this.enabled(input)
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: [],
    })
    const fixed = await this.prepare(c, input, tx)
    return tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: fixed.references,
    })
  }
  async save(
    c: RequestContext,
    input: LegacyPlanLedgerSelection & { readonly previewFingerprint: string },
    tx: EnterpriseTransactionalPorts,
  ) {
    this.enabled(input)
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: [],
    })
    const fixed = await this.prepare(c, input, tx)
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: fixed.references,
    })
    if (fixed.fingerprint !== input.previewFingerprint) throw new PlatformError('STALE_REVISION')
    if (!tx.legacyPlanProjections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.legacyPlanProjections.insert(fixed.projection)
    const revision = fixed.revision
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
            boundaryRevisionId: fixed.boundary.id,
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
      projection: fixed.projection,
      boundary: fixed.boundary,
      revision,
      total: fixed.total,
      previewFingerprint: fixed.fingerprint,
      scenario: fixed.scenario,
    }
  }
  async read(c: RequestContext, scope: EnterpriseScope, projectionId: string) {
    const fixed = await this.d.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(c, scope))
      if (!tx.legacyPlanProjections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const projection = await tx.legacyPlanProjections.getById(scope, projectionId)
      if (!projection) throw new PlatformError('NOT_FOUND')
      const references = await tx.legacyPlanProjections.requiredAccessReferences(projection)
      await tx.currentAccess.requireReadAccess({ ...this.request(c, scope), references })
      return { projection, references }
    })
    await this.d.currentAccess.requireReadAccess({
      ...this.request(c, scope),
      references: fixed.references,
    })
    return fixed.projection
  }
}
