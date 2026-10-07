import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertServiceWorkloadBindingRevision,
  type ExistingProjectWorkload,
  type ServiceWorkloadBinding,
  type ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
import {
  assertWorkloadRegistration,
  assertWorkloadSplitPolicy,
  assertWorkloadSplitMatches,
  type WorkloadRegistration,
  type WorkloadSplitPolicyRevision,
} from '@/domain/enterprise/workload-mapping'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { enterpriseRevisionHash } from '../revision-hash'
import type {
  WorkloadBindingFields,
  WorkloadSplitFields,
  WorkloadRegistrationFields,
  WorkloadBindingView,
  WorkloadSplitView,
} from '../dtos/workload-mapping'
import type {
  WorkloadMappingUnitOfWork,
  WorkloadMappingReadPorts,
  WorkloadMappingTransactionalPorts,
  WorkloadMappingAuditRecorder,
} from '../ports/workload-mapping-unit-of-work'
export interface WorkloadMappingDependencies {
  readonly unitOfWork: WorkloadMappingUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly audit: WorkloadMappingAuditRecorder
}
export type WorkloadMappingEdit = {
  readonly scope: EnterpriseScope
  readonly recordId?: string
  readonly expectedRevisionId?: string
  readonly expectedGeneration?: number
} & (
  | { readonly kind: 'binding'; readonly fields: WorkloadBindingFields }
  | { readonly kind: 'split_policy'; readonly fields: WorkloadSplitFields }
)
const same = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : a.toLowerCase() === b.toLowerCase()
export class WorkloadMappings {
  constructor(private readonly deps: WorkloadMappingDependencies) {}
  private enabled() {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'workload_mappings')
    if (typeof this.deps.audit !== 'function') throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  private write<T>(
    tx: WorkloadMappingTransactionalPorts | null | undefined,
    work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>,
  ) {
    this.enabled()
    return tx ? work(tx) : this.deps.unitOfWork.writeSnapshot(work)
  }
  private meta(
    context: RequestContext,
    entityId: string,
    createdBy: string,
    previous: { id: string; revisionNo: number } | null,
  ) {
    return {
      id: this.deps.ids.next(),
      entityId,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: context.now.toISOString(),
      createdBy,
    }
  }
  private async hash<T extends EnterpriseRevision>(value: T): Promise<T> {
    return { ...value, payloadHash: await enterpriseRevisionHash(value, this.deps.hasher) }
  }
  private async writeActor(
    context: RequestContext,
    scope: EnterpriseScope,
    tx: WorkloadMappingTransactionalPorts,
  ) {
    assertEnterpriseScope(scope)
    return tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
  }
  private async source(
    scope: EnterpriseScope,
    fields: WorkloadBindingFields | WorkloadSplitFields,
    tx: WorkloadMappingReadPorts,
  ) {
    const s = await tx.services.getProjectWorkload(
      scope,
      fields.projectWorkloadId,
      fields.scenarioRevisionId,
    )
    if (!s || !same(s.projectId, fields.projectId)) throw new PlatformError('NOT_FOUND')
    return s
  }
  private async liveSource(
    scope: EnterpriseScope,
    fields: WorkloadBindingFields | WorkloadSplitFields,
    tx: WorkloadMappingReadPorts,
  ) {
    const source = await this.source(scope, fields, tx),
      scenario = await tx.workloadMappings.readScenarioSource(scope, {
        projectId: source.projectId,
        scenarioRevisionId: source.scenarioRevisionId,
      })
    if (!scenario) throw new PlatformError('NOT_FOUND')
    if (scenario.projectStatus !== 'active' || scenario.scenarioStatus !== 'active')
      throw new PlatformError('VALIDATION_FAILED')
    return source
  }
  async register(
    context: RequestContext,
    input: { scope: EnterpriseScope; fields: WorkloadRegistrationFields },
    transaction?: WorkloadMappingTransactionalPorts | null,
  ) {
    return this.write(transaction, async (tx) => {
      const actor = await this.writeActor(context, input.scope, tx),
        f = input.fields
      const source = await tx.workloadMappings.readScenarioSource(input.scope, {
        projectId: f.projectId,
        scenarioRevisionId: f.scenarioRevisionId,
      })
      if (!source) throw new PlatformError('NOT_FOUND')
      if (
        !same(source.scenarioHeadRevisionId, f.expectedScenarioHeadRevisionId) ||
        source.inputHash !== f.expectedInputHash
      )
        throw new PlatformError('STALE_REVISION')
      if (
        source.projectStatus !== 'active' ||
        source.scenarioStatus !== 'active' ||
        !source.templateWorkloadIds.includes(f.templateWorkloadId)
      )
        throw new PlatformError('VALIDATION_FAILED')
      if (source.registeredWorkloads.some((w) => w.templateWorkloadId === f.templateWorkloadId))
        throw new PlatformError('REVISION_CONFLICT')
      const workloadId = f.projectWorkloadId ?? this.deps.ids.next(),
        r: WorkloadRegistration = await this.hash({
          ...input.scope,
          ...this.meta(context, workloadId, actor.userId, null),
          projectId: f.projectId,
          projectWorkloadId: workloadId,
          scenarioRevisionId: f.scenarioRevisionId,
          templateWorkloadId: f.templateWorkloadId,
          quantity: f.quantity,
          scenarioId: source.scenarioId,
          scenarioHeadRevisionId: f.expectedScenarioHeadRevisionId,
          sourceInputHash: source.inputHash,
          quantityBasis: 'declared_assumption',
          assumptionReason: f.assumptionReason,
          syntheticDependency: true,
        })
      assertWorkloadRegistration(r)
      const existing: ExistingProjectWorkload = {
        ...input.scope,
        projectId: r.projectId,
        projectWorkloadId: r.projectWorkloadId,
        scenarioRevisionId: r.scenarioRevisionId,
        templateWorkloadId: r.templateWorkloadId,
        quantity: r.quantity,
      }
      await tx.services.registerProjectWorkload(existing)
      await tx.workloadMappings.saveRegistration(r)
      await this.deps.audit(
        { ...context, actor },
        {
          kind: 'registration',
          ...input.scope,
          projectId: r.projectId,
          projectWorkloadId: r.projectWorkloadId,
          scenarioRevisionId: r.scenarioRevisionId,
          targetId: r.projectWorkloadId,
          beforeRevisionId: null,
          afterRevisionId: r.id,
          generation: 1,
        },
        tx,
      )
      return r
    })
  }
  async authorizeRegistrationReplay(
    context: RequestContext,
    input: { scope: EnterpriseScope; fields: WorkloadRegistrationFields },
    tx: WorkloadMappingTransactionalPorts,
  ) {
    this.enabled()
    await this.writeActor(context, input.scope, tx)
    const f = input.fields,
      s = await tx.workloadMappings.readScenarioSource(input.scope, {
        projectId: f.projectId,
        scenarioRevisionId: f.scenarioRevisionId,
      })
    if (
      !s ||
      s.inputHash !== f.expectedInputHash ||
      !s.templateWorkloadIds.includes(f.templateWorkloadId)
    )
      throw new PlatformError('NOT_FOUND')
  }
  private async build(
    context: RequestContext,
    input: WorkloadMappingEdit,
    actorId: string,
    previous: ServiceWorkloadBindingRevision | WorkloadSplitPolicyRevision | null,
    entityId: string,
    tx: WorkloadMappingReadPorts,
  ) {
    const source = await this.source(input.scope, input.fields, tx),
      base = {
        ...input.scope,
        ...this.meta(context, entityId, actorId, previous),
        projectId: source.projectId,
        projectWorkloadId: source.projectWorkloadId,
        scenarioRevisionId: source.scenarioRevisionId,
        templateWorkloadId: source.templateWorkloadId,
        sourceQuantity: source.quantity,
        allocations: input.fields.allocations.map((a) => ({ ...a, ...input.scope })),
        unallocatedQuantity: input.fields.unallocatedQuantity,
        unallocatedShare: input.fields.unallocatedShare,
        evidence: input.fields.evidence,
      }
    if (input.kind === 'split_policy') {
      const r: WorkloadSplitPolicyRevision = await this.hash({
        ...base,
        kind: 'workload_split_policy',
        reason: input.fields.reason,
        splitPolicyRevisionId: null,
      })
      assertWorkloadSplitPolicy(r, source)
      return r
    }
    const r: ServiceWorkloadBindingRevision = await this.hash({
      ...base,
      splitPolicyRevisionId: input.fields.splitPolicyRevisionId,
    })
    assertServiceWorkloadBindingRevision(r, source)
    if (r.splitPolicyRevisionId) {
      const p = await tx.splitPolicies.getRevision(input.scope, r.splitPolicyRevisionId)
      if (!p) throw new PlatformError('NOT_FOUND')
      assertWorkloadSplitMatches(p, r, source)
    }
    return r
  }
  private async references(
    scope: EnterpriseScope,
    r: ServiceWorkloadBindingRevision,
    tx: WorkloadMappingReadPorts,
    purpose: 'read' | 'process',
  ) {
    for (const a of r.allocations) {
      const service = await tx.services.getRevision(scope, a.serviceRevisionId)
      if (!service || !same(service.entityId, a.serviceId)) throw new PlatformError('NOT_FOUND')
      const period = r.sourceQuantity.period
      if (
        Date.parse(period.start) < Date.parse(service.effectivePeriod.start) ||
        Date.parse(period.end) > Date.parse(service.effectivePeriod.end) ||
        period.timeZone !== service.effectivePeriod.timeZone
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    const refs = [
      ...(await tx.workloadMappings.validateEvidence(
        scope,
        r.evidence,
        r.allocations.map((a) => a.serviceRevisionId),
        purpose,
      )),
    ]
    for (const ref of r.evidence) {
      if (!['telemetry', 'labor_record'].includes(ref.dataType)) continue
      const value = await tx.evidence.getEvidence(
        ref.scope === 'public' ? { scope: 'public' } : { scope: 'organization', ...scope },
        ref.revisionId,
      )
      if (
        !value ||
        (value.originalUnit !== null && value.originalUnit !== r.sourceQuantity.unit) ||
        (value.population !== null && value.population !== r.sourceQuantity.populationId)
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    if (r.splitPolicyRevisionId) {
      const p = await tx.splitPolicies.getRevision(scope, r.splitPolicyRevisionId)
      if (!p) throw new PlatformError('NOT_FOUND')
      const source = await this.source(scope, r, tx)
      assertWorkloadSplitMatches(p, r, source)
      refs.push(
        ...(await tx.workloadMappings.validateEvidence(
          scope,
          p.evidence,
          p.allocations.map((a) => a.serviceRevisionId),
          purpose,
        )),
      )
    }
    return refs
  }
  private async policyRef(
    scope: EnterpriseScope,
    r: ServiceWorkloadBindingRevision,
    tx: WorkloadMappingReadPorts,
  ) {
    if (r.splitPolicyRevisionId === null) return null
    const policy = await tx.splitPolicies.getRevision(scope, r.splitPolicyRevisionId)
    if (!policy) throw new PlatformError('INTEGRITY_VIOLATION')
    return { entityId: policy.entityId, revisionId: policy.id }
  }
  async save(
    context: RequestContext,
    input: WorkloadMappingEdit,
    transaction?: WorkloadMappingTransactionalPorts | null,
  ): Promise<WorkloadBindingView | WorkloadSplitView> {
    return this.write(transaction, async (tx) => {
      const actor = await this.writeActor(context, input.scope, tx)
      await this.liveSource(input.scope, input.fields, tx)
      const identity = input.recordId
        ? input.kind === 'binding'
          ? await tx.workloadMappings.getBinding(input.scope, input.recordId)
          : await tx.splitPolicies.getById(input.scope, input.recordId)
        : null
      let previous: ServiceWorkloadBindingRevision | WorkloadSplitPolicyRevision | null = null
      if (input.recordId) {
        assertEnterpriseUuid(input.recordId)
        if (!identity || identity.archivedAt !== null) throw new PlatformError('NOT_FOUND')
        if (
          !same(identity.currentRevisionId, input.expectedRevisionId ?? null) ||
          identity.generation !== input.expectedGeneration
        )
          throw new PlatformError('STALE_REVISION')
        if (
          !same(identity.projectId, input.fields.projectId) ||
          !same(identity.projectWorkloadId, input.fields.projectWorkloadId) ||
          !same(identity.scenarioRevisionId, input.fields.scenarioRevisionId)
        )
          throw new PlatformError('VALIDATION_FAILED')
        previous =
          input.kind === 'binding'
            ? await tx.services.getWorkloadBindingRevision(input.scope, identity.currentRevisionId!)
            : await tx.splitPolicies.getRevision(input.scope, identity.currentRevisionId!)
        if (!previous || previous.entityId !== identity.id)
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (Date.parse(identity.updatedAt) > context.now.getTime())
          throw new PlatformError('VALIDATION_FAILED')
      } else if (
        input.kind === 'binding' &&
        (
          await tx.services.getWorkloadBindings(
            input.scope,
            input.fields.projectWorkloadId,
            input.fields.scenarioRevisionId,
          )
        ).length > 0
      )
        throw new PlatformError('REVISION_CONFLICT')
      const id = identity?.id ?? this.deps.ids.next(),
        r = await this.build(context, input, actor.userId, previous, id, tx)
      const references = await this.references(input.scope, r, tx, 'process')
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references,
      })
      const created: ServiceWorkloadBinding = identity ?? {
        ...input.scope,
        id,
        currentRevisionId: null,
        generation: 0,
        createdAt: context.now.toISOString(),
        updatedAt: context.now.toISOString(),
        createdBy: actor.userId,
        archivedAt: null,
        projectId: r.projectId,
        projectWorkloadId: r.projectWorkloadId,
        scenarioRevisionId: r.scenarioRevisionId,
      }
      if (!identity) {
        if (input.kind === 'binding') await tx.services.insertWorkloadBinding(created)
        else await tx.splitPolicies.insert(created)
      }
      const saved =
        input.kind === 'binding'
          ? await tx.services.saveWorkloadBinding(input.scope, {
              revision: r,
              expectedRevisionId: previous?.id ?? null,
              expectedGeneration: identity?.generation ?? 0,
            })
          : await tx.splitPolicies.saveRevision(input.scope, {
              revision: r as WorkloadSplitPolicyRevision,
              expectedRevisionId: previous?.id ?? null,
              expectedGeneration: identity?.generation ?? 0,
            })
      if (!saved) throw new PlatformError('STALE_REVISION')
      await this.deps.audit(
        { ...context, actor },
        {
          kind: input.kind,
          ...input.scope,
          projectId: r.projectId,
          projectWorkloadId: r.projectWorkloadId,
          scenarioRevisionId: r.scenarioRevisionId,
          targetId: id,
          beforeRevisionId: previous?.id ?? null,
          afterRevisionId: r.id,
          generation: r.revisionNo,
        },
        tx,
      )
      const next = {
          ...created,
          currentRevisionId: r.id,
          generation: r.revisionNo,
          updatedAt: r.createdAt,
        },
        registration = await tx.workloadMappings.getRegistration(
          input.scope,
          r.projectWorkloadId,
          r.scenarioRevisionId,
        ),
        labels = {
          quantityBasis: registration
            ? ('declared_assumption' as const)
            : ('legacy_declared' as const),
          syntheticDependency: true as const,
        }
      return input.kind === 'binding'
        ? {
            binding: next,
            revision: r,
            splitPolicy: await this.policyRef(input.scope, r, tx),
            ...labels,
          }
        : { policy: next, revision: r as WorkloadSplitPolicyRevision, ...labels }
    })
  }
  async authorizeReplay(
    context: RequestContext,
    input: WorkloadMappingEdit,
    tx: WorkloadMappingTransactionalPorts,
  ) {
    this.enabled()
    const actor = await this.writeActor(context, input.scope, tx),
      r = await this.build(
        context,
        input,
        actor.userId,
        null,
        input.recordId ?? this.deps.ids.next(),
        tx,
      )
    const references = await this.references(input.scope, r, tx, 'process')
    await tx.currentAccess.requireWriteAccess({
      actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references,
    })
  }
  async scenarioSource(
    context: RequestContext,
    scope: EnterpriseScope,
    projectId: string,
    scenarioRevisionId: string,
  ) {
    return this.read(context, scope, async (tx) => {
      const value = await tx.workloadMappings.readScenarioSource(scope, {
        projectId,
        scenarioRevisionId,
      })
      if (!value) throw new PlatformError('NOT_FOUND')
      return { value, revisions: [] }
    })
  }
  async registration(
    context: RequestContext,
    scope: EnterpriseScope,
    workloadId: string,
    scenarioRevisionId: string,
  ) {
    return this.read(context, scope, async (tx) => {
      const value = await tx.workloadMappings.getRegistration(scope, workloadId, scenarioRevisionId)
      if (!value) throw new PlatformError('NOT_FOUND')
      return { value, revisions: [] }
    })
  }
  async readBinding(
    context: RequestContext,
    scope: EnterpriseScope,
    id: string,
    kind: 'binding' | 'split_policy',
    revisionId?: string,
  ) {
    return this.read(context, scope, async (tx) => {
      const identity =
        kind === 'binding'
          ? await tx.workloadMappings.getBinding(scope, id)
          : await tx.splitPolicies.getById(scope, id)
      if (!identity) throw new PlatformError('NOT_FOUND')
      const fixed = revisionId ?? identity.currentRevisionId
      if (!fixed) throw new PlatformError('NOT_FOUND')
      const r =
        kind === 'binding'
          ? await tx.services.getWorkloadBindingRevision(scope, fixed)
          : await tx.splitPolicies.getRevision(scope, fixed)
      if (!r || !same(r.entityId, id)) throw new PlatformError('NOT_FOUND')
      const registration = await tx.workloadMappings.getRegistration(
          scope,
          r.projectWorkloadId,
          r.scenarioRevisionId,
        ),
        labels = {
          quantityBasis: registration
            ? ('declared_assumption' as const)
            : ('legacy_declared' as const),
          syntheticDependency: true as const,
        }
      return {
        value:
          kind === 'binding'
            ? {
                binding: identity,
                revision: r,
                splitPolicy: await this.policyRef(scope, r, tx),
                ...labels,
              }
            : { policy: identity, revision: r, ...labels },
        revisions: [r],
      }
    })
  }
  async listBindings(
    context: RequestContext,
    scope: EnterpriseScope,
    workloadId: string,
    scenarioRevisionId: string,
  ) {
    return this.read(context, scope, async (tx) => {
      if (!(await tx.services.getProjectWorkload(scope, workloadId, scenarioRevisionId)))
        throw new PlatformError('NOT_FOUND')
      const revisions = await tx.services.getWorkloadBindings(
          scope,
          workloadId,
          scenarioRevisionId,
        ),
        registration = await tx.workloadMappings.getRegistration(
          scope,
          workloadId,
          scenarioRevisionId,
        )
      const value: WorkloadBindingView[] = []
      for (const revision of revisions) {
        const binding = await tx.workloadMappings.getBinding(scope, revision.entityId)
        if (!binding) throw new PlatformError('INTEGRITY_VIOLATION')
        value.push({
          binding,
          splitPolicy: await this.policyRef(scope, revision, tx),
          revision,
          quantityBasis: registration ? 'declared_assumption' : 'legacy_declared',
          syntheticDependency: true,
        })
      }
      return { value, revisions }
    })
  }
  private async read<T>(
    context: RequestContext,
    scope: EnterpriseScope,
    work: (
      tx: WorkloadMappingReadPorts,
    ) => Promise<{ value: T; revisions: readonly ServiceWorkloadBindingRevision[] }>,
  ) {
    assertEnterpriseScope(scope)
    const output = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const out = await work(tx),
        references = (
          await Promise.all(out.revisions.map((r) => this.references(scope, r, tx, 'read')))
        ).flat()
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return out
    })
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const references = (
        await Promise.all(output.revisions.map((r) => this.references(scope, r, tx, 'read')))
      ).flat()
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references,
      })
    })
    return output.value
  }
}
export const recordWorkloadMappingAudit: WorkloadMappingAuditRecorder = async (context, c, tx) => {
  const actions = {
    registration: 'enterprise.project_workload_registered',
    binding: 'enterprise.workload_binding_revised',
    split_policy: 'enterprise.workload_split_policy_revised',
  } as const
  const details = {
    projectId: c.projectId,
    projectWorkloadId: c.projectWorkloadId,
    scenarioRevisionId: c.scenarioRevisionId,
    revisionId: c.afterRevisionId,
    dataMode: c.dataMode,
  }
  await recordAuditEvent(
    context,
    {
      organizationId: c.organizationId,
      action: actions[c.kind],
      targetId: c.targetId,
      beforeRevisionId: c.beforeRevisionId,
      afterRevisionId: c.afterRevisionId,
      details: c.kind === 'registration' ? details : { ...details, generation: c.generation },
    },
    tx.audit,
  )
}
