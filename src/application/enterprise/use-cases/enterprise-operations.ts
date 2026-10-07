import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { assertEnterpriseScope } from '@/domain/enterprise/context'
import {
  assertOperatingRecord,
  summarizeOperatingRecord,
  type OperatingRecord,
  type OperatingModelRecord,
  type OperatingIdentity,
  type OperatingRecordKind,
  type OperatingCalculationRef,
  type OperatingExecutionRef,
} from '@/domain/enterprise/operating-revisions'
import type { OperatingModel } from '@/domain/enterprise/operating-model'
import type { AiAssistedWorkInput } from '@/domain/enterprise/operating-time'
import type { DemandPolicy } from '@/domain/enterprise/demand-policy'
import { applyDemandPolicy } from '@/domain/enterprise/demand-policy'
import {
  validateRedeploymentPlan,
  type RedeploymentStage,
} from '@/domain/enterprise/redeployment-plan'
import {
  evaluateOperatingSensitivity,
  type OperatingSensitivityScenario,
} from '@/domain/enterprise/sensitivity'
import type {
  OperatingUnitOfWork,
  OperatingReadPorts,
  OperatingTransactionalPorts,
  OperatingAuditRecorder,
} from '../ports/operating-unit-of-work'
import { operatingToJson } from '../dtos/operating-records'
export interface OperatingDependencies {
  readonly unitOfWork: OperatingUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly audit: OperatingAuditRecorder
}
interface CommonFields {
  readonly name: string
  readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
}
export type OperatingEditFields =
  | (CommonFields & {
      readonly kind: 'operating_model'
      readonly serviceId: string
      readonly serviceRevisionId: string
      readonly model: Omit<OperatingModel, 'scope'>
      readonly assisted: Omit<AiAssistedWorkInput, 'scope'>
      readonly pricing: OperatingModelRecord['pricing']
      readonly laborDatasetRevisionId: string | null
    })
  | (CommonFields & {
      readonly kind: 'demand_policy'
      readonly operatingRevisionId: string
      readonly policy: Omit<DemandPolicy, 'scope'>
    })
  | (CommonFields & {
      readonly kind: 'redeployment_plan'
      readonly operatingRevisionId: string
      readonly sources: readonly { readonly capacityId: string; readonly minutes: string }[]
    })
export interface OperatingEdit {
  readonly scope: EnterpriseScope
  readonly fields: OperatingEditFields
  readonly recordId?: string
  readonly expectedRevisionId?: string
  readonly expectedGeneration?: number
}
export interface OperatingEventInput {
  readonly scope: EnterpriseScope
  readonly recordId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly event: {
    readonly capacitySourceId: string
    readonly targetServiceId: string
    readonly targetServiceRevisionId: string
    readonly roleId: string
    readonly minutes: string
    readonly stage: RedeploymentStage
    readonly previousEventId: string | null
    readonly evidenceRef: EnterpriseEvidenceRef | null
    readonly execution: OperatingCalculationRef | OperatingExecutionRef | null
    readonly laborDatasetRevisionId: string | null
    readonly claimBasis: 'planned' | 'synthetic' | 'actual'
  }
}
export class EnterpriseOperations {
  constructor(private readonly deps: OperatingDependencies) {}
  private enabled() {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'operations')
    if (typeof this.deps.audit !== 'function') throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
  private write<T>(
    tx: OperatingTransactionalPorts | null | undefined,
    work: (tx: OperatingTransactionalPorts) => Promise<T>,
  ) {
    this.enabled()
    return tx ? work(tx) : this.deps.unitOfWork.writeSnapshot(work)
  }
  private async metadata(
    scope: EnterpriseScope,
    entityId: string,
    actorId: string,
    now: Date,
    previous: OperatingRecord | null,
  ) {
    return {
      ...scope,
      id: this.deps.ids.next(),
      entityId,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: now.toISOString(),
      createdBy: actorId,
    }
  }
  private async hash<T extends OperatingRecord>(record: T): Promise<T> {
    const payload = Object.fromEntries(
      Object.entries(record).filter(([key]) => key !== 'payloadHash'),
    )
    return {
      ...record,
      payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(operatingToJson(payload))),
    }
  }
  private async build(
    context: RequestContext,
    input: OperatingEdit,
    actorId: string,
    previous: OperatingRecord | null,
    tx: OperatingReadPorts,
  ): Promise<OperatingRecord> {
    const fields = input.fields,
      meta = await this.metadata(
        input.scope,
        previous?.entityId ?? input.recordId ?? this.deps.ids.next(),
        actorId,
        context.now,
        previous,
      )
    if (fields.kind === 'operating_model')
      return this.hash({
        ...fields,
        ...meta,
        model: { ...fields.model, scope: input.scope },
        assisted: { ...fields.assisted, scope: input.scope },
        claimBasis: 'assumption',
      })
    const operating = await tx.operations.getRevision(input.scope, fields.operatingRevisionId)
    if (!operating || operating.kind !== 'operating_model') throw new PlatformError('NOT_FOUND')
    const base = {
      ...meta,
      kind: fields.kind,
      serviceId: operating.serviceId,
      serviceRevisionId: operating.serviceRevisionId,
      name: fields.name,
      evidenceRefs: fields.evidenceRefs,
      operatingRevisionId: operating.id,
    }
    if (fields.kind === 'demand_policy')
      return this.hash({
        ...base,
        kind: 'demand_policy',
        policy: { ...fields.policy, scope: input.scope },
        operationallyApplied: false,
      })
    const sources = fields.sources.map((source) => {
      const cap = operating.model.capacities.find((cap) => cap.id === source.capacityId)
      if (!cap) throw new PlatformError('VALIDATION_FAILED')
      return {
        capacitySourceId: cap.capacitySourceId,
        roleId: cap.roleId,
        availableMinutes: source.minutes,
        evidenceState: operating.laborDatasetRevisionId
          ? ('observed' as const)
          : ('planned' as const),
      }
    })
    return this.hash({
      ...base,
      kind: 'redeployment_plan',
      plan: { scope: input.scope, period: operating.model.period, sources, events: [] },
      eventBindings: [],
    })
  }
  private async authorize(
    context: RequestContext,
    record: OperatingRecord,
    tx: OperatingTransactionalPorts,
  ) {
    const references = await tx.operations.validateSources(record)
    return tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: record.organizationId,
      action: 'enterprise.write',
      references,
    })
  }
  async authorizeReplay(
    context: RequestContext,
    input: OperatingEdit,
    tx: OperatingTransactionalPorts,
  ) {
    this.enabled()
    assertEnterpriseScope(input.scope)
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const record = await this.build(context, input, actor.userId, null, tx)
    await this.authorize(context, record, tx)
  }
  async save(
    context: RequestContext,
    input: OperatingEdit,
    transaction?: OperatingTransactionalPorts | null,
  ) {
    assertEnterpriseScope(input.scope)
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const identity = input.recordId
        ? await tx.operations.getById(input.scope, input.recordId)
        : null
      if (
        input.recordId &&
        (!identity || identity.kind !== input.fields.kind || identity.archivedAt !== null)
      )
        throw new PlatformError('NOT_FOUND')
      if (
        identity &&
        (identity.currentRevisionId !== input.expectedRevisionId ||
          identity.generation !== input.expectedGeneration)
      )
        throw new PlatformError('STALE_REVISION')
      if (identity?.kind === 'redeployment_plan') throw new PlatformError('VALIDATION_FAILED')
      const previous = identity?.currentRevisionId
        ? await tx.operations.getRevision(input.scope, identity.currentRevisionId)
        : null
      const record = await this.build(context, input, actor.userId, previous, tx)
      assertOperatingRecord(record)
      await this.authorize(context, record, tx)
      const created: OperatingIdentity = identity ?? {
        ...input.scope,
        id: record.entityId,
        kind: record.kind,
        serviceId: record.serviceId,
        currentRevisionId: null,
        generation: 0,
        createdAt: record.createdAt,
        updatedAt: record.createdAt,
        createdBy: actor.userId,
        archivedAt: null,
      }
      if (!identity) await tx.operations.insert(created)
      if (
        !(await tx.operations.saveRevision(input.scope, {
          revision: record,
          expectedRevisionId: previous?.id ?? null,
          expectedGeneration: identity?.generation ?? 0,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.deps.audit(
        { ...context, actor },
        {
          kind: record.kind,
          organizationId: record.organizationId,
          dataMode: record.dataMode,
          serviceId: record.serviceId,
          targetId: record.entityId,
          beforeRevisionId: previous?.id ?? null,
          afterRevisionId: record.id,
          generation: record.revisionNo,
          eventId: null,
          stage: null,
        },
        tx,
      )
      return this.view(
        {
          ...created,
          currentRevisionId: record.id,
          generation: record.revisionNo,
          updatedAt: record.createdAt,
        },
        record,
        tx,
      )
    })
  }
  private async view(
    identity: OperatingIdentity,
    revision: OperatingRecord,
    tx: OperatingReadPorts,
  ) {
    if (revision.kind === 'operating_model')
      return { identity, revision, summary: summarizeOperatingRecord(revision) }
    if (revision.kind === 'redeployment_plan')
      return {
        identity,
        revision,
        summary: {
          ...validateRedeploymentPlan(revision.plan),
          actualResultStatus: revision.eventBindings.some((b) => b.claimBasis === 'actual')
            ? ('fixed_observation' as const)
            : ('not_observed' as const),
        },
      }
    const source = await tx.operations.getRevision(revision, revision.operatingRevisionId)
    if (!source || source.kind !== 'operating_model') throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      identity,
      revision,
      summary: {
        ...applyDemandPolicy(revision, source.assisted.demand, revision.policy),
        operationallyApplied: false,
      },
    }
  }
  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    id: string,
    kind: OperatingRecordKind,
    revisionId?: string,
  ) {
    const output = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      const identity = await tx.operations.getById(scope, id)
      if (!identity || identity.kind !== kind) throw new PlatformError('NOT_FOUND')
      const record = await tx.operations.getRevision(
        scope,
        revisionId ?? identity.currentRevisionId ?? '',
      )
      if (!record || record.entityId !== id || record.kind !== kind)
        throw new PlatformError('NOT_FOUND')
      const references = await tx.operations.validateSources(record)
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return { view: await this.view(identity, record, tx), record }
    })
    await this.deps.unitOfWork.readSnapshot(async (tx) =>
      tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references: await tx.operations.validateSources(output.record),
      }),
    )
    return output.view
  }
  async list(context: RequestContext, scope: EnterpriseScope, serviceId: string) {
    const identities = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      if (!(await tx.services.getById(scope, serviceId))) throw new PlatformError('NOT_FOUND')
      return tx.operations.list(scope, serviceId, 100)
    })
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      }),
    )
    return identities
  }
  async authorizeEventReplay(
    context: RequestContext,
    input: OperatingEventInput,
    tx: OperatingTransactionalPorts,
  ) {
    this.enabled()
    const r = await tx.operations.getRevision(input.scope, input.expectedRevisionId)
    if (!r || r.kind !== 'redeployment_plan' || r.entityId !== input.recordId)
      throw new PlatformError('NOT_FOUND')
    await this.authorize(context, await this.eventRevision(context, input, r, tx), tx)
  }
  private async eventRevision(
    context: RequestContext,
    input: OperatingEventInput,
    previous: Extract<OperatingRecord, { kind: 'redeployment_plan' }>,
    tx: OperatingTransactionalPorts,
  ) {
    const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      }),
      e = input.event,
      id = this.deps.ids.next()
    if (
      e.stage === 'planned' &&
      (e.evidenceRef !== null ||
        e.execution !== null ||
        e.laborDatasetRevisionId !== null ||
        e.claimBasis !== 'planned')
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (
      e.stage !== 'planned' &&
      (e.evidenceRef?.scope !== 'organization' || e.claimBasis === 'planned')
    )
      throw new PlatformError('VALIDATION_FAILED')
    const event = {
      id,
      capacitySourceId: e.capacitySourceId,
      targetServiceId: e.targetServiceId,
      roleId: e.roleId,
      minutes: e.minutes,
      stage: e.stage,
      previousEventId: e.previousEventId,
      evidenceRevisionId: e.stage === 'planned' ? null : e.evidenceRef!.revisionId,
    }
    const r = {
      ...previous,
      ...(await this.metadata(input.scope, previous.entityId, actor.userId, context.now, previous)),
      plan: { ...previous.plan, events: [...previous.plan.events, event] },
      eventBindings: [
        ...previous.eventBindings,
        {
          eventId: id,
          targetServiceRevisionId: e.targetServiceRevisionId,
          evidenceRef: e.evidenceRef,
          execution: e.execution,
          laborDatasetRevisionId: e.laborDatasetRevisionId,
          claimBasis: e.claimBasis,
        },
      ],
    }
    assertOperatingRecord(r)
    return this.hash(r)
  }
  async appendEvent(
    context: RequestContext,
    input: OperatingEventInput,
    transaction?: OperatingTransactionalPorts | null,
  ) {
    return this.write(transaction, async (tx) => {
      await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const identity = await tx.operations.getById(input.scope, input.recordId)
      if (!identity || identity.kind !== 'redeployment_plan') throw new PlatformError('NOT_FOUND')
      if (
        identity.currentRevisionId !== input.expectedRevisionId ||
        identity.generation !== input.expectedGeneration
      )
        throw new PlatformError('STALE_REVISION')
      const previous = await tx.operations.getRevision(input.scope, input.expectedRevisionId)
      if (!previous || previous.kind !== 'redeployment_plan' || previous.entityId !== identity.id)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const record = await this.eventRevision(context, input, previous, tx),
        actor = await this.authorize(context, record, tx)
      if (
        !(await tx.operations.saveRevision(input.scope, {
          revision: record,
          expectedRevisionId: previous.id,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('STALE_REVISION')
      await this.deps.audit(
        { ...context, actor },
        {
          kind: record.kind,
          organizationId: record.organizationId,
          dataMode: record.dataMode,
          serviceId: record.serviceId,
          targetId: record.entityId,
          beforeRevisionId: previous.id,
          afterRevisionId: record.id,
          generation: record.revisionNo,
          eventId: record.plan.events.at(-1)!.id,
          stage: input.event.stage,
        },
        tx,
      )
      return this.view(
        {
          ...identity,
          currentRevisionId: record.id,
          generation: record.revisionNo,
          updatedAt: record.createdAt,
        },
        record,
        tx,
      )
    })
  }
  async sensitivity(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      revisionIds: readonly string[]
      baselineRevisionId: string
      scenarios: readonly OperatingSensitivityScenario[]
    },
  ) {
    const loaded = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const records: OperatingModelRecord[] = []
      for (const id of input.revisionIds) {
        const r = await tx.operations.getRevision(input.scope, id)
        if (!r || r.kind !== 'operating_model' || !r.pricing)
          throw new PlatformError('VALIDATION_REQUIRED')
        records.push(r)
      }
      const references = (
        await Promise.all(records.map((r) => tx.operations.validateSources(r, 'process')))
      ).flat()
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return {
        records,
        result: evaluateOperatingSensitivity(
          input.scope,
          records.map((r) => ({ id: r.id, assumptions: r.assisted, ...r.pricing! })),
          input.scenarios,
          input.baselineRevisionId,
        ),
      }
    })
    await this.deps.unitOfWork.readSnapshot(async (tx) =>
      tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references: (
          await Promise.all(loaded.records.map((r) => tx.operations.validateSources(r, 'process')))
        ).flat(),
      }),
    )
    return loaded.result
  }
}

/** 등록한 공통 action 사전에만 기록한다. 원문·공수·금액을 감사 details로 복사하지 않는다. */
export const recordOperatingAudit: OperatingAuditRecorder = async (context, change, tx) => {
  const actions = {
    operating_model: 'enterprise.operating_model_revised',
    demand_policy: 'enterprise.demand_policy_revised',
    redeployment_plan: 'enterprise.redeployment_plan_revised',
  } as const
  const details = {
    serviceId: change.serviceId,
    revisionId: change.afterRevisionId,
    generation: change.generation,
    dataMode: change.dataMode,
  }
  await recordAuditEvent(
    context,
    {
      organizationId: change.organizationId,
      action: change.eventId ? 'enterprise.redeployment_event_recorded' : actions[change.kind],
      targetId: change.targetId,
      beforeRevisionId: change.beforeRevisionId,
      afterRevisionId: change.afterRevisionId,
      details: change.eventId
        ? { ...details, eventId: change.eventId, stage: change.stage! }
        : details,
    },
    tx.audit,
  )
}
