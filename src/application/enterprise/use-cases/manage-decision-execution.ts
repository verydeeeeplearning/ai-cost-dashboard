import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertDecisionExecutionObservation,
  assertDecisionExecutionTransition,
  type DecisionExecutionPlanRevision,
  type DecisionExecutionObservation,
} from '@/domain/enterprise/decision-execution-plan'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { enterpriseRevisionHash } from '../revision-hash'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { supplyChainExecutionEligibleIds } from '../supply-chain-selection'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { EnterpriseDecisions } from './decisions'
import type {
  CreateDecisionExecutionInput,
  DecisionExecutionRef,
  DecisionExecutionView,
  RecordDecisionExecutionInput,
  TransitionDecisionExecutionInput,
} from '../dtos/decision-execution-plan'

export class ManageDecisionExecution {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      capabilities: EnterpriseCapabilities
      requestNow?: () => Date
      decisions: Pick<EnterpriseDecisions, 'readDecisionEvaluationInSnapshot'> &
        Partial<Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>>
    },
  ) {}
  private async access(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationReadPorts,
    write = false,
  ) {
    if (!tx.workflow || !tx.workItems) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    if (write) assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    return tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: write ? 'enterprise.write' : 'enterprise.read',
    })
  }
  private async fixed(
    c: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    recordId: string,
    tx: ObservationReadPorts,
    purpose: 'read' | 'process',
  ) {
    const selection = await tx.evaluations.getDecisionRecord(scope, recordId)
    if (
      !selection ||
      selection.selectionType !== 'select' ||
      !selection.selectedAlternativeRevisionId
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const input = { scope, caseId, evaluationRunId: selection.evaluationRunId }
    const fixed =
      selection.evaluationContractVersion === 'token-supply-chain/1'
        ? await (() => {
            if (!this.deps.decisions.readSupplyChainEvaluationInSnapshot)
              throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
            return this.deps.decisions.readSupplyChainEvaluationInSnapshot(c, input, tx, purpose)
          })()
        : await this.deps.decisions.readDecisionEvaluationInSnapshot(c, input, tx, purpose)
    if (
      selection.evaluationContractVersion === 'token-supply-chain/1' &&
      (fixed.document.format !== 'ai-cost-dashboard/token-supply-chain-evaluation' ||
        !supplyChainExecutionEligibleIds(fixed.document.result).includes(
          selection.selectedAlternativeRevisionId,
        ))
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const caseRevision = await tx.cases.getRevision(scope, selection.caseRevisionId)
    if (
      !caseRevision ||
      caseRevision.entityId !== caseId ||
      fixed.caseRevisionId !== selection.caseRevisionId
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (caseRevision.targets.length !== 1 || caseRevision.targets[0]?.type !== 'service')
      throw new PlatformError('VALIDATION_REQUIRED', 'EXECUTION_SINGLE_SERVICE_TARGET_REQUIRED')
    return { selection, fixed, target: caseRevision.targets[0] }
  }
  private async loaded(input: DecisionExecutionRef, tx: ObservationReadPorts) {
    const identity = await tx.workflow!.getById(input.scope, input.planId)
    const revision = identity?.currentRevisionId
      ? await tx.workflow!.getRevision(input.scope, identity.currentRevisionId)
      : null
    if (
      !identity ||
      !revision ||
      revision.kind !== 'execution_plan' ||
      revision.schemaVersion !== 1 ||
      !revision.decisionRecordId
    )
      throw new PlatformError('NOT_FOUND')
    return { identity, revision }
  }
  async readInSnapshot(
    c: RequestContext,
    input: DecisionExecutionRef,
    tx: ObservationReadPorts,
  ): Promise<DecisionExecutionView> {
    await this.access(c, input.scope, tx)
    const { identity, revision } = await this.loaded(input, tx)
    const { selection, target } = await this.fixed(
      c,
      input.scope,
      input.caseId,
      revision.decisionRecordId!,
      tx,
      'read',
    )
    const observations: DecisionExecutionObservation[] = []
    for (const id of revision.fields.observationRevisionIds) {
      const row = await tx.observations.getRevision(input.scope, 'execution_observation', id)
      if (
        !row ||
        row.recordKind !== 'execution_observation' ||
        row.executionPlanId !== input.planId ||
        row.decisionRecordId !== selection.id
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      observations.push(row)
    }
    return {
      planId: input.planId,
      revisionId: revision.id,
      generation: identity.generation,
      caseId: input.caseId,
      selection,
      target,
      fields: revision.fields,
      observations,
      syntheticDependency: revision.syntheticDependency,
      completedMeans: 'observation_finished_not_benefit_achieved',
    }
  }
  async read(c: RequestContext, input: DecisionExecutionRef) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.readInSnapshot(c, input, tx))
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.readInSnapshot({ ...c, now: this.deps.requestNow?.() ?? c.now }, input, tx),
    )
    if (canonicalJson(first) !== canonicalJson(second))
      throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
  async listInSnapshot(
    c: RequestContext,
    input: { scope: EnterpriseScope; caseId: string },
    tx: ObservationReadPorts,
  ) {
    await this.access(c, input.scope, tx)
    if (!(await tx.cases.getById(input.scope, input.caseId))) throw new PlatformError('NOT_FOUND')
    const identities = await tx.workflow!.list(input.scope, { kind: 'execution_plan', limit: 99 })
    if (identities.length === 99) throw new PlatformError('VALIDATION_REQUIRED')
    const items: DecisionExecutionView[] = []
    for (const row of identities) {
      const revision = row.currentRevisionId
        ? await tx.workflow!.getRevision(input.scope, row.currentRevisionId)
        : null
      const caseRevision = revision?.caseRevisionId
        ? await tx.cases.getRevision(input.scope, revision.caseRevisionId)
        : null
      if (caseRevision?.entityId === input.caseId)
        items.push(await this.readInSnapshot(c, { ...input, planId: row.id }, tx))
    }
    return { items }
  }
  async list(c: RequestContext, input: { scope: EnterpriseScope; caseId: string }) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.listInSnapshot(c, input, tx))
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.listInSnapshot({ ...c, now: this.deps.requestNow?.() ?? c.now }, input, tx),
    )
    if (canonicalJson(first) !== canonicalJson(second))
      throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
  async authorizeCreateReplay(
    c: RequestContext,
    input: CreateDecisionExecutionInput,
    tx: ObservationTransactionalPorts,
  ) {
    await this.access(c, input.scope, tx, true)
    const fixed = await this.fixed(
      c,
      input.scope,
      input.caseId,
      input.decisionRecordId,
      tx,
      'process',
    )
    const current = await tx.evaluations.getCurrentDecisionRecord(input.scope, input.caseId)
    const caseIdentity = await tx.cases.getById(input.scope, input.caseId)
    if (
      current?.id !== input.decisionRecordId ||
      caseIdentity?.currentRevisionId !== fixed.selection.caseRevisionId
    )
      throw new PlatformError('REVISION_CONFLICT')
    if (fixed.fixed.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    if (input.fields.assigneeUserId)
      await tx.workItems!.requireActiveAssignee(
        input.scope,
        input.fields.assigneeUserId,
        input.fields.ownerRole,
      )
  }
  async authorizeReplay(
    c: RequestContext,
    input: DecisionExecutionRef,
    tx: ObservationTransactionalPorts,
  ) {
    const actor = await this.access(c, input.scope, tx, true)
    const { identity, revision } = await this.loaded(input, tx)
    await tx.workItems!.lockAssignmentUsers(input.scope, [
      actor.userId,
      identity.createdBy,
      ...(revision.fields.assigneeUserId ? [revision.fields.assigneeUserId] : []),
    ])
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const member = (await tx.workItems!.assignees(input.scope)).users.find(
      (row) => row.userId === actor.userId,
    )
    if (
      !member?.roles.includes('admin') &&
      (actor.userId !== (revision.fields.assigneeUserId ?? identity.createdBy) ||
        !member?.roles.includes(revision.fields.ownerRole as 'editor' | 'admin'))
    )
      throw new PlatformError('FORBIDDEN')
    await this.fixed(c, input.scope, input.caseId, revision.decisionRecordId!, tx, 'process')
  }
  private async append(
    c: RequestContext,
    tx: ObservationTransactionalPorts,
    unsigned: DecisionExecutionPlanRevision,
    generation: number,
  ) {
    const revision = {
      ...unsigned,
      payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
    }
    if (
      !(await tx.workflow!.appendRevision(revision, {
        revision,
        expectedRevisionId: revision.parentRevisionId,
        expectedGeneration: generation,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    await recordAuditEvent(
      c,
      {
        organizationId: revision.organizationId,
        action: 'enterprise.execution_plan_changed',
        targetId: revision.entityId,
        beforeRevisionId: revision.parentRevisionId,
        afterRevisionId: revision.id,
        details: {
          revisionId: revision.id,
          generation: revision.revisionNo,
          state: revision.fields.state,
        },
      },
      tx.audit,
    )
  }
  async create(
    c: RequestContext,
    input: CreateDecisionExecutionInput,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      await this.authorizeCreateReplay(c, input, tx)
      if (
        !['editor', 'admin'].includes(input.fields.ownerRole) ||
        input.fields.rollbackCriteria.length === 0
      )
        throw new PlatformError('VALIDATION_REQUIRED')
      const pre = await this.access(c, input.scope, tx, true)
      await tx.workItems!.lockAssignmentUsers(input.scope, [
        pre.userId,
        ...(input.fields.assigneeUserId ? [input.fields.assigneeUserId] : []),
      ])
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      await this.authorizeCreateReplay(c, input, tx)
      const { selection, fixed } = await this.fixed(
        c,
        input.scope,
        input.caseId,
        input.decisionRecordId,
        tx,
        'process',
      )
      const id = this.deps.ids.next(),
        at = c.now.toISOString()
      await tx.workflow!.insert({
        ...input.scope,
        id,
        kind: 'execution_plan',
        naturalKey: `execution-plan:${id}`,
        currentRevisionId: null,
        generation: 0,
        createdBy: actor.userId,
        createdAt: at,
        updatedAt: at,
      })
      await this.append(
        c,
        tx,
        {
          ...input.scope,
          id: this.deps.ids.next(),
          entityId: id,
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          payloadHash: '0'.repeat(64),
          createdBy: actor.userId,
          createdAt: at,
          kind: 'execution_plan',
          caseRevisionId: selection.caseRevisionId,
          evaluationRunId: selection.evaluationRunId,
          decisionRecordId: selection.id,
          syntheticDependency: fixed.document.result.syntheticDependency,
          fields: {
            ...input.fields,
            plannedStart: new Date(input.fields.plannedStart).toISOString(),
            plannedEnd: new Date(input.fields.plannedEnd).toISOString(),
            state: 'planned',
            observationRevisionIds: [],
          },
        },
        0,
      )
      return this.readInSnapshot(c, { ...input, planId: id }, tx)
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  private async change(
    c: RequestContext,
    input: TransitionDecisionExecutionInput | RecordDecisionExecutionInput,
    tx: ObservationTransactionalPorts,
  ) {
    await this.authorizeReplay(c, input, tx)
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const { identity, revision } = await this.loaded(input, tx)
    if (
      identity.generation !== input.expectedGeneration ||
      revision.id !== input.expectedRevisionId
    )
      throw new PlatformError('REVISION_CONFLICT')
    const view = await this.readInSnapshot(c, input, tx)
    let fields = revision.fields
    if ('observation' in input) {
      if (
        ['cancelled', 'rolled_back'].includes(fields.state) &&
        !input.observation.correctsObservationRevisionId
      )
        throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
      if (view.target.type !== 'service')
        throw new PlatformError('VALIDATION_REQUIRED', 'EXECUTION_SERVICE_TARGET_REQUIRED')
      if (fields.observationRevisionIds.length >= 128)
        throw new PlatformError('VALIDATION_REQUIRED')
      const prior = input.observation.correctsObservationRevisionId
      if (
        prior &&
        (!fields.observationRevisionIds.includes(prior) ||
          view.observations.some((row) => row.correctsObservationRevisionId === prior))
      )
        throw new PlatformError('VALIDATION_REQUIRED')
      const row: DecisionExecutionObservation = {
        ...input.scope,
        ...input.observation,
        id: this.deps.ids.next(),
        entityId: this.deps.ids.next(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        recordKind: 'execution_observation',
        serviceId: view.target.serviceId,
        executionPlanId: input.planId,
        decisionRecordId: view.selection.id,
        syntheticDependency: true,
      }
      assertDecisionExecutionObservation(row)
      const saved = { ...row, payloadHash: await enterpriseRevisionHash(row, this.deps.hasher) }
      if (!(await tx.observations.save(saved, { revisionId: null, generation: 0 })))
        throw new PlatformError('REVISION_CONFLICT')
      fields = { ...fields, observationRevisionIds: [...fields.observationRevisionIds, row.id] }
    } else {
      try {
        assertDecisionExecutionTransition(fields.state, input.state, view.observations)
      } catch {
        throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
      }
      fields = { ...fields, state: input.state }
    }
    await this.append(
      c,
      tx,
      {
        ...revision,
        id: this.deps.ids.next(),
        parentRevisionId: revision.id,
        revisionNo: identity.generation + 1,
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        fields,
        syntheticDependency: revision.syntheticDependency || 'observation' in input,
      },
      identity.generation,
    )
    return this.readInSnapshot(c, input, tx)
  }
  async transition(
    c: RequestContext,
    input: TransitionDecisionExecutionInput,
    tx?: ObservationTransactionalPorts | null,
  ) {
    return tx
      ? this.change(c, input, tx)
      : this.deps.unitOfWork.writeSnapshot((tx) => this.change(c, input, tx))
  }
  async recordObservation(
    c: RequestContext,
    input: RecordDecisionExecutionInput,
    tx?: ObservationTransactionalPorts | null,
  ) {
    return tx
      ? this.change(c, input, tx)
      : this.deps.unitOfWork.writeSnapshot((tx) => this.change(c, input, tx))
  }
}
