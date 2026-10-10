import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { assertOutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import { assertWorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { DecisionServiceQualityBindingCodec } from '../ports/decision-service-quality-bindings'
import {
  DECISION_SERVICE_QUALITY_BINDING_POLICY,
  type DecisionServiceQualityBindingLookup,
  type DecisionServiceQualityBindingRegistration,
  type StoredDecisionServiceQualityBinding,
} from '../dtos/decision-service-quality-binding'

interface Dependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly codec: DecisionServiceQualityBindingCodec
}
export async function readDecisionServiceQualityBindingInSnapshot(
  context: RequestContext,
  scope: EnterpriseScope,
  lookup: DecisionServiceQualityBindingLookup,
  tx: EnterpriseReadPorts,
) {
  await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: scope.organizationId,
    action: 'enterprise.read',
    references: [
      { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
    ],
  })
  if (!tx.qualityBindings) return null
  const binding = await tx.qualityBindings.findFixed(scope, lookup)
  if (!binding) return null
  assertSameEnterpriseScope(scope, binding)
  const state = await tx.qualityBindings.currentState(scope, binding.id)
  if (!state || state.bindingRevisionId !== binding.id)
    throw new PlatformError('INTEGRITY_VIOLATION')
  assertSameEnterpriseScope(scope, state)
  return { binding, state }
}
export class DecisionServiceQualityBindings {
  constructor(private readonly deps: Dependencies) {}
  private access(context: RequestContext, scope: EnterpriseScope, write = false) {
    return {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: write ? ('measurement.manage' as const) : ('enterprise.read' as const),
      references: [
        {
          kind: 'organization' as const,
          organizationId: scope.organizationId,
          dataKind: 'measurement' as const,
        },
      ],
    }
  }
  private hash(body: object) {
    return this.deps.hasher.sha256Hex(canonicalJson(body))
  }
  private writing(scope: EnterpriseScope) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'services')
    assertEnterpriseScope(scope)
    if (scope.dataMode !== 'demo') throw new PlatformError('VALIDATION_BLOCKED')
  }
  async readInSnapshot(
    context: RequestContext,
    scope: EnterpriseScope,
    lookup: DecisionServiceQualityBindingLookup,
    tx: EnterpriseReadPorts,
  ) {
    return readDecisionServiceQualityBindingInSnapshot(context, scope, lookup, tx)
  }
  /** 같은 고정 본문을 쓰는 응답 직전에도 현재 철회 상태를 다시 조회합니다. */
  async currentActive(
    context: RequestContext,
    binding: StoredDecisionServiceQualityBinding,
    tx: EnterpriseReadPorts,
  ) {
    await tx.currentAccess.requireReadAccess(this.access(context, binding))
    const stored = await tx.qualityBindings?.getById(binding, binding.id)
    if (!stored || stored.payloadHash !== binding.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const state = await tx.qualityBindings!.currentState(binding, binding.id)
    if (!state) throw new PlatformError('INTEGRITY_VIOLATION')
    return state.state === 'active' ? { binding: stored, state } : null
  }
  async register(
    context: RequestContext,
    raw: {
      readonly scope: EnterpriseScope
      readonly fields: DecisionServiceQualityBindingRegistration
    },
    transaction?: EnterpriseTransactionalPorts,
  ) {
    this.writing(raw.scope)
    const input = structuredClone(raw),
      fields = this.deps.codec.normalizeRegistration(input.fields)
    assertEnterpriseScope(input.scope)
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.access(context, input.scope, true),
      )
      if (!tx.qualityBindings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const service = await tx.services.getRevision(input.scope, fields.serviceRevisionId)
      const definition = await tx.measurements.getOutcomeDefinition(
        input.scope,
        fields.definitionRevisionId,
      )
      const requirement = await tx.measurements.getRequirement(
        input.scope,
        fields.requirementRevisionId,
      )
      if (
        !service ||
        !definition ||
        !requirement ||
        definition.serviceId !== service.entityId ||
        requirement.serviceId !== service.entityId
      )
        throw new PlatformError('NOT_FOUND')
      assertSameEnterpriseScope(input.scope, service)
      assertSameEnterpriseScope(input.scope, definition)
      assertSameEnterpriseScope(input.scope, requirement)
      assertOutcomeDefinitionRevision(definition)
      assertWorkloadRequirementRevision(requirement, definition)
      if (
        definition.status !== 'complete' ||
        definition.outcomeKind !== 'joint_quality_slo' ||
        requirement.status !== 'complete' ||
        definition.period.timeZone !== service.effectivePeriod.timeZone ||
        Date.parse(definition.period.start) < Date.parse(service.effectivePeriod.start) ||
        Date.parse(definition.period.end) > Date.parse(service.effectivePeriod.end)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const lookup = {
        serviceRevisionId: service.id,
        definitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        definitionKey: fields.definitionKey,
      }
      const existing = await tx.qualityBindings.findFixed(input.scope, lookup)
      if (existing) {
        if (
          existing.definitionHash !== definition.payloadHash ||
          existing.requirementHash !== requirement.payloadHash ||
          existing.policyVersion !== DECISION_SERVICE_QUALITY_BINDING_POLICY ||
          existing.reason !== fields.reason ||
          existing.unit !== definition.unit ||
          existing.populationId !== definition.populationId ||
          !sameEnterprisePeriod(existing.period, definition.period)
        )
          throw new PlatformError('REVISION_CONFLICT', 'QUALITY_POLICY_IMMUTABLE')
        const state = await tx.qualityBindings.currentState(input.scope, existing.id)
        if (!state) throw new PlatformError('INTEGRITY_VIOLATION')
        return { binding: existing, state }
      }
      const body = {
        ...input.scope,
        ...lookup,
        format: 'ai-cost-dashboard/service-quality-binding' as const,
        version: 1 as const,
        id: this.deps.ids.next(),
        serviceId: service.entityId,
        definitionHash: definition.payloadHash,
        requirementHash: requirement.payloadHash,
        policyVersion: DECISION_SERVICE_QUALITY_BINDING_POLICY,
        unit: definition.unit,
        populationId: definition.populationId,
        period: definition.period,
        reason: fields.reason,
        createdBy: actor.userId,
        createdAt: context.now.toISOString(),
      }
      const binding = this.deps.codec.parseBinding({ ...body, payloadHash: await this.hash(body) })
      await tx.qualityBindings.insert(binding)
      const stateBody = {
        ...input.scope,
        format: 'ai-cost-dashboard/service-quality-binding-state' as const,
        version: 1 as const,
        id: this.deps.ids.next(),
        bindingRevisionId: binding.id,
        revisionNo: 1,
        parentRevisionId: null,
        state: 'active' as const,
        reason: fields.reason,
        createdBy: actor.userId,
        createdAt: context.now.toISOString(),
      }
      const state = this.deps.codec.parseState({
        ...stateBody,
        payloadHash: await this.hash(stateBody),
      })
      if (!(await tx.qualityBindings.appendState(state, null, 0)))
        throw new PlatformError('STALE_REVISION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.quality_binding_registered',
          targetId: binding.id,
          afterRevisionId: state.id,
          details: {},
        },
        tx.audit,
      )
      return { binding, state }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async withdraw(
    context: RequestContext,
    raw: {
      readonly scope: EnterpriseScope
      readonly bindingRevisionId: string
      readonly expectedStateRevisionId: string
      readonly expectedGeneration: number
      readonly reason: string
    },
    transaction?: EnterpriseTransactionalPorts,
  ) {
    this.writing(raw.scope)
    const input = structuredClone(raw)
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.bindingRevisionId)
    assertEnterpriseUuid(input.expectedStateRevisionId)
    if (
      !Number.isSafeInteger(input.expectedGeneration) ||
      input.expectedGeneration < 1 ||
      !input.reason.trim()
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.access(context, input.scope, true),
      )
      if (!tx.qualityBindings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const binding = await tx.qualityBindings.getById(input.scope, input.bindingRevisionId)
      if (!binding) throw new PlatformError('NOT_FOUND')
      const previous = await tx.qualityBindings.currentState(input.scope, binding.id)
      if (
        !previous ||
        previous.id !== input.expectedStateRevisionId ||
        previous.revisionNo !== input.expectedGeneration ||
        previous.state !== 'active'
      )
        throw new PlatformError('STALE_REVISION')
      const body = {
        ...input.scope,
        format: 'ai-cost-dashboard/service-quality-binding-state' as const,
        version: 1 as const,
        id: this.deps.ids.next(),
        bindingRevisionId: binding.id,
        revisionNo: previous.revisionNo + 1,
        parentRevisionId: previous.id,
        state: 'withdrawn' as const,
        reason: input.reason,
        createdBy: actor.userId,
        createdAt: context.now.toISOString(),
      }
      const state = this.deps.codec.parseState({ ...body, payloadHash: await this.hash(body) })
      if (!(await tx.qualityBindings.appendState(state, previous.id, previous.revisionNo)))
        throw new PlatformError('STALE_REVISION')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.quality_binding_withdrawn',
          targetId: binding.id,
          beforeRevisionId: previous.id,
          afterRevisionId: state.id,
          details: {},
        },
        tx.audit,
      )
      return { binding, state }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  /** 저장 완료 응답을 재전송하기 전에 현재 권한과 고정 입력만 확인합니다. */
  async authorizeRegistrationReplay(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: DecisionServiceQualityBindingRegistration
    },
    tx: EnterpriseTransactionalPorts,
  ) {
    this.writing(input.scope)
    const fields = this.deps.codec.normalizeRegistration(input.fields)
    await tx.currentAccess.requireWriteAccess(this.access(context, input.scope, true))
    const binding = await tx.qualityBindings?.findFixed(input.scope, fields)
    if (!binding || binding.reason !== fields.reason) throw new PlatformError('NOT_FOUND')
    const definition = await tx.measurements.getOutcomeDefinition(
      input.scope,
      fields.definitionRevisionId,
    )
    const requirement = await tx.measurements.getRequirement(
      input.scope,
      fields.requirementRevisionId,
    )
    if (
      !definition ||
      !requirement ||
      definition.payloadHash !== binding.definitionHash ||
      requirement.payloadHash !== binding.requirementHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const state = await tx.qualityBindings!.currentState(input.scope, binding.id)
    if (!state) throw new PlatformError('INTEGRITY_VIOLATION')
    if (state.state === 'withdrawn') throw new PlatformError('STALE_REVISION')
  }
  async authorizeWithdrawalReplay(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly bindingRevisionId: string
      readonly expectedStateRevisionId: string
      readonly expectedGeneration: number
      readonly reason: string
    },
    tx: EnterpriseTransactionalPorts,
  ) {
    this.writing(input.scope)
    const actor = await tx.currentAccess.requireWriteAccess(this.access(context, input.scope, true))
    const binding = await tx.qualityBindings?.getById(input.scope, input.bindingRevisionId)
    if (!binding) throw new PlatformError('NOT_FOUND')
    const state = await tx.qualityBindings!.currentState(input.scope, binding.id)
    if (
      !state ||
      state.state !== 'withdrawn' ||
      state.parentRevisionId !== input.expectedStateRevisionId ||
      state.revisionNo !== input.expectedGeneration + 1 ||
      state.reason !== input.reason ||
      state.createdBy !== actor.userId
    )
      throw new PlatformError('STALE_REVISION')
  }
}
