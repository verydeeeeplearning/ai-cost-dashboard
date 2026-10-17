import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertDecisionReviewTransition,
  DECISION_REVIEW_OWNER_ROLES,
  type DecisionReviewRequestRevision,
  type DecisionReviewState,
} from '@/domain/enterprise/decision-review-request'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import { enterpriseRevisionHash } from '../revision-hash'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { EnterpriseDecisions } from './decisions'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { SupplyChainComparisonHydrator } from '../ports/supply-chain-comparison-hydrator'
import type {
  AssignDecisionReviewInput,
  CreateDecisionReviewInput,
  TransitionDecisionReviewInput,
  DecisionReviewRequestView,
  DecisionReviewRequestList,
} from '../dtos/decision-review-request'
type WorkRevision = Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
type ReviewEvaluationReader = Pick<EnterpriseDecisions, 'readDecisionEvaluationInSnapshot'> &
  Partial<Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>>
interface ReviewEvaluationPin {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly contractVersion?: 'token-supply-chain/1'
}
/** 새 요청은 명시 namespace를, 저장 요청의 읽기는 실제 불변 target 형식을 사용합니다. */
export async function readDecisionReviewEvaluation(
  decisions: ReviewEvaluationReader,
  c: RequestContext,
  input: ReviewEvaluationPin,
  tx: EnterpriseReadPorts,
  purpose: 'read' | 'process',
  storedTarget = false,
) {
  const stored = storedTarget
    ? await tx.evaluations.getSupplyChainById?.(input.scope, input.evaluationRunId)
    : null
  if (input.contractVersion !== undefined && input.contractVersion !== 'token-supply-chain/1')
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  if (input.contractVersion === 'token-supply-chain/1' || stored) {
    if (!decisions.readSupplyChainEvaluationInSnapshot)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const fixed = await decisions.readSupplyChainEvaluationInSnapshot(
      c,
      { scope: input.scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      tx,
      purpose,
    )
    if (purpose === 'process' && !storedTarget) {
      const identity = await tx.cases.getById(input.scope, input.caseId)
      if (
        !identity ||
        identity.archivedAt !== null ||
        identity.currentRevisionId !== fixed.caseRevisionId
      )
        throw new PlatformError('STALE_REVISION')
    }
    return fixed
  }
  return decisions.readDecisionEvaluationInSnapshot(c, input, tx, purpose)
}
export class ManageDecisionReview {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      capabilities: EnterpriseCapabilities
      requestNow?: () => Date
      decisions: ReviewEvaluationReader
      supplyChainHydrator?: SupplyChainComparisonHydrator
    },
  ) {}
  private async loaded(tx: ObservationReadPorts, scope: EnterpriseScope, id: string) {
    const identity = await tx.workflow?.getById(scope, id),
      revision = identity?.currentRevisionId
        ? await tx.workflow?.getRevision(scope, identity.currentRevisionId)
        : null
    if (
      !identity ||
      !revision ||
      revision.kind !== 'review_request' ||
      revision.schemaVersion !== 1
    )
      throw new PlatformError('NOT_FOUND')
    return { identity, revision }
  }
  private async fixed(
    c: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    revision: DecisionReviewRequestRevision,
    tx: ObservationReadPorts,
    purpose: 'read' | 'process',
  ) {
    if (!revision.caseRevisionId || !revision.evaluationRunId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const fixed = await readDecisionReviewEvaluation(
      this.deps.decisions,
      c,
      { scope, caseId, evaluationRunId: revision.evaluationRunId },
      tx,
      purpose,
      true,
    )
    if (fixed.caseRevisionId !== revision.caseRevisionId)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return fixed
  }
  private async commandFixed(
    c: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; contractVersion?: 'token-supply-chain/1' },
    revision: DecisionReviewRequestRevision,
    tx: ObservationReadPorts,
  ) {
    const fixed = await this.fixed(c, input.scope, input.caseId, revision, tx, 'process')
    if (
      (fixed.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') !==
      (input.contractVersion === 'token-supply-chain/1')
    )
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return fixed
  }
  private async qualified(
    c: RequestContext,
    row: DecisionReviewRequestRevision,
    tx: ObservationReadPorts,
  ) {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: row.organizationId,
      action: 'enterprise.write',
    })
    const member = (await tx.workItems!.assignees(row)).users.find(
      (user) => user.userId === actor.userId,
    )
    if (
      !member ||
      !member.roles.includes(row.fields.ownerRole as 'editor' | 'admin') ||
      (row.fields.assigneeUserId !== null && row.fields.assigneeUserId !== actor.userId)
    )
      throw new PlatformError('FORBIDDEN')
  }
  private async author(
    c: RequestContext,
    row: DecisionReviewRequestRevision,
    creator: string,
    tx: ObservationReadPorts,
  ) {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: row.organizationId,
      action: 'enterprise.write',
    })
    const member = (await tx.workItems!.assignees(row)).users.find((u) => u.userId === actor.userId)
    if (actor.userId !== creator && !member?.roles.includes('admin'))
      throw new PlatformError('FORBIDDEN')
  }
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
  private async view(
    c: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    id: string,
    tx: ObservationReadPorts,
  ): Promise<DecisionReviewRequestView> {
    await this.access(c, scope, tx)
    const { identity, revision } = await this.loaded(tx, scope, id),
      fixed = await this.fixed(c, scope, caseId, revision, tx, 'read')
    const options = await tx.workItems!.assignees(scope),
      work = await tx.workflow!.findByNaturalKey(scope, 'work_item', `review-request:${id}`)
    const assigneeOptions = {
      roles: [...DECISION_REVIEW_OWNER_ROLES],
      users: options.users.filter((user) =>
        user.roles.some((role) => DECISION_REVIEW_OWNER_ROLES.some((allowed) => allowed === role)),
      ),
    }
    let supersededRequestExpectedHead: { revisionId: string; generation: number } | null = null
    if (revision.fields.supersedesRequestId) {
      const prior = await this.loaded(tx, scope, revision.fields.supersedesRequestId)
      await this.fixed(c, scope, caseId, prior.revision, tx, 'read')
      supersededRequestExpectedHead = {
        revisionId: prior.revision.id,
        generation: prior.identity.generation,
      }
    }
    const allowedTransitions: DecisionReviewState[] = []
    let canAssign = false
    try {
      await this.access(c, scope, tx, true)
      await this.fixed(c, scope, caseId, revision, tx, 'process')
      if (['draft', 'submitted', 'changes_requested'].includes(revision.fields.state)) {
        try {
          await this.author(c, revision, identity.createdBy, tx)
          canAssign = true
        } catch (error) {
          if (!(error instanceof PlatformError) || error.code !== 'FORBIDDEN') throw error
        }
      }
      for (const next of [
        'submitted',
        'changes_requested',
        'reviewed',
        'rejected',
        'withdrawn',
      ] as const) {
        try {
          assertDecisionReviewTransition(revision.fields.state, next)
          if (
            next === 'submitted' &&
            revision.fields.assigneeUserId &&
            !options.users.some(
              (user) =>
                user.userId === revision.fields.assigneeUserId &&
                user.roles.includes(revision.fields.ownerRole as 'editor' | 'admin'),
            )
          )
            continue
          if (['changes_requested', 'reviewed', 'rejected'].includes(next))
            await this.qualified(c, revision, tx)
          else await this.author(c, revision, identity.createdBy, tx)
          allowedTransitions.push(next)
        } catch (error) {
          if (
            !(error instanceof InvalidInputError) &&
            !(error instanceof PlatformError && error.code === 'FORBIDDEN')
          )
            throw error
        }
      }
    } catch (error) {
      if (
        !(error instanceof PlatformError) ||
        ![
          'FORBIDDEN',
          'VALIDATION_BLOCKED',
          'EVIDENCE_ACCESS_REVOKED',
          'ENGINE_VERSION_UNAVAILABLE',
        ].includes(error.code)
      )
        throw error
    }
    const author = options.users.find(
      (user) =>
        user.userId === identity.createdBy &&
        user.roles.some((role) => DECISION_REVIEW_OWNER_ROLES.some((allowed) => allowed === role)),
    )
    return {
      item: {
        ...scope,
        requestId: id,
        revisionId: revision.id,
        generation: identity.generation,
        caseId,
        caseRevisionId: revision.caseRevisionId!,
        evaluationRunId: revision.evaluationRunId!,
        evaluationFingerprint: fixed.document.fingerprint,
        ...(fixed.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
          ? { evaluationContractVersion: 'token-supply-chain/1' as const }
          : {}),
        state: revision.fields.state,
        ownerRole: revision.fields.ownerRole,
        assigneeUserId: revision.fields.assigneeUserId,
        reason: revision.fields.reason,
        supersedesRequestId: revision.fields.supersedesRequestId,
        workItemId: work?.id ?? null,
        syntheticDependency: revision.syntheticDependency,
        reviewedMeans: 'review_only',
        availableTransitions: allowedTransitions,
        canAssign,
        nextActionOwner: ['draft', 'changes_requested'].includes(revision.fields.state)
          ? {
              kind: 'author',
              userId: author?.userId ?? null,
              role: author ? (author.roles.includes('editor') ? 'editor' : 'admin') : null,
            }
          : revision.fields.state === 'submitted'
            ? {
                kind: 'reviewer',
                userId: revision.fields.assigneeUserId,
                role: revision.fields.ownerRole,
              }
            : { kind: 'none', userId: null, role: null },
        supersededRequestExpectedHead,
      },
      assigneeOptions,
    }
  }
  private async append(
    c: RequestContext,
    tx: ObservationTransactionalPorts,
    row: DecisionReviewRequestRevision,
    state: DecisionReviewState,
    reason: string,
    assignment?: { ownerRole: 'editor' | 'admin'; assigneeUserId: string | null },
  ) {
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: row.organizationId,
      action: 'enterprise.write',
    })
    const unsigned = {
      ...row,
      id: this.deps.ids.next(),
      revisionNo: row.revisionNo + 1,
      parentRevisionId: row.id,
      payloadHash: '0'.repeat(64),
      createdBy: actor.userId,
      createdAt: c.now.toISOString(),
      fields: { ...row.fields, state, reason, ...assignment },
    }
    const revision = {
      ...unsigned,
      payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
    }
    if (
      !(await tx.workflow!.appendRevision(row, {
        revision,
        expectedRevisionId: row.id,
        expectedGeneration: row.revisionNo,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    await this.work(tx, revision)
    await this.audit(c, tx, revision, row.id)
    return revision
  }
  private async audit(
    c: RequestContext,
    tx: ObservationTransactionalPorts,
    row: DecisionReviewRequestRevision,
    before: string | null,
  ) {
    await recordAuditEvent(
      c,
      {
        organizationId: row.organizationId,
        action: 'enterprise.review_request_changed',
        targetId: row.entityId,
        beforeRevisionId: before,
        afterRevisionId: row.id,
        details: { revisionId: row.id, generation: row.revisionNo, state: row.fields.state },
      },
      tx.audit,
    )
  }
  private async work(tx: ObservationTransactionalPorts, row: DecisionReviewRequestRevision) {
    const naturalKey = `review-request:${row.entityId}`,
      existing = await tx.workflow!.findByNaturalKey(row, 'work_item', naturalKey)
    const request = await tx.workflow!.getById(row, row.entityId)
    if (!request) throw new PlatformError('INTEGRITY_VIOLATION')
    const creator = (await tx.workItems!.assignees(row)).users.find(
      (user) =>
        user.userId === request.createdBy &&
        user.roles.some((role) => DECISION_REVIEW_OWNER_ROLES.some((allowed) => allowed === role)),
    )
    if (row.fields.state === 'draft' && !existing) return
    let prior: WorkRevision | null = null
    if (existing?.currentRevisionId) {
      const value = await tx.workflow!.getRevision(row, existing.currentRevisionId)
      if (
        !value ||
        value.kind !== 'work_item' ||
        value.schemaVersion !== 1 ||
        value.caseRevisionId !== row.caseRevisionId ||
        value.evaluationRunId !== row.evaluationRunId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      prior = value
    }
    const id = existing?.id ?? this.deps.ids.next()
    if (!existing)
      await tx.workflow!.insert({
        organizationId: row.organizationId,
        dataMode: row.dataMode,
        id,
        kind: 'work_item',
        naturalKey,
        currentRevisionId: null,
        generation: 0,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        updatedAt: row.createdAt,
      })
    const state =
      row.fields.state === 'submitted'
        ? 'open'
        : row.fields.state === 'changes_requested'
          ? 'waiting'
          : row.fields.state === 'reviewed'
            ? 'resolved'
            : 'dismissed'
    const unsigned: WorkRevision = {
      organizationId: row.organizationId,
      dataMode: row.dataMode,
      id: this.deps.ids.next(),
      entityId: id,
      revisionNo: (existing?.generation ?? 0) + 1,
      parentRevisionId: prior?.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      kind: 'work_item',
      caseRevisionId: row.caseRevisionId,
      evaluationRunId: row.evaluationRunId,
      decisionRecordId: null,
      syntheticDependency: row.syntheticDependency,
      fields: {
        state,
        title: row.fields.state === 'changes_requested' ? '수정 평가 준비' : '고정 평가 검토 요청',
        ownerRole:
          row.fields.state === 'changes_requested'
            ? creator?.roles.includes('editor')
              ? 'editor'
              : 'admin'
            : row.fields.ownerRole,
        assigneeUserId:
          row.fields.state === 'changes_requested'
            ? (creator?.userId ?? null)
            : row.fields.assigneeUserId,
        dueAt: prior?.fields.dueAt ?? null,
        deferUntil: null,
        reason: row.fields.reason,
        signalKeys: [],
      },
    }
    if (
      !(await tx.workflow!.appendRevision(row, {
        revision: {
          ...unsigned,
          payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
        },
        expectedRevisionId: prior?.id ?? null,
        expectedGeneration: existing?.generation ?? 0,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
  }
  async read(
    c: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      requestId: string
      contractVersion?: 'token-supply-chain/1'
    },
  ) {
    const work = async (tx: ObservationReadPorts, context: RequestContext) => {
      const view = await this.view(context, input.scope, input.caseId, input.requestId, tx)
      if (view.item.evaluationContractVersion !== input.contractVersion)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      return view
    }
    const first = await this.deps.unitOfWork.readSnapshot((tx) => work(tx, c)),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        work(tx, { ...c, now: this.deps.requestNow?.() ?? c.now }),
      )
    if (canonicalJson(first) !== canonicalJson(second))
      throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
  async authorizeCreateReplay(
    c: RequestContext,
    input: CreateDecisionReviewInput,
    tx: ObservationTransactionalPorts,
  ) {
    await this.access(c, input.scope, tx, true)
    const fixed = await readDecisionReviewEvaluation(this.deps.decisions, c, input, tx, 'process')
    if (fixed.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    if (input.assigneeUserId)
      await tx.workItems!.requireActiveAssignee(input.scope, input.assigneeUserId, input.ownerRole)
    if (input.supersedes) {
      const prior = await this.loaded(tx, input.scope, input.supersedes.requestId)
      await this.fixed(c, input.scope, input.caseId, prior.revision, tx, 'process')
      await this.author(c, prior.revision, prior.identity.createdBy, tx)
    }
  }
  async list(
    c: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      evaluationRunId?: string
      contractVersion?: 'token-supply-chain/1'
    },
  ): Promise<DecisionReviewRequestList> {
    const work = async (
      tx: ObservationReadPorts,
      c: RequestContext,
    ): Promise<DecisionReviewRequestList> => {
      await this.access(c, input.scope, tx)
      const caseIdentity = await tx.cases.getById(input.scope, input.caseId)
      if (!caseIdentity) throw new PlatformError('NOT_FOUND')
      const identities = await tx.workflow!.list(input.scope, { kind: 'review_request', limit: 99 })
      if (identities.length === 99)
        throw new PlatformError('VALIDATION_REQUIRED', 'REVIEW_REQUEST_LIST_LIMIT')
      const items: DecisionReviewRequestView['item'][] = []
      for (const identity of identities) {
        const row = await this.loaded(tx, input.scope, identity.id)
        const fixedCase = await tx.cases.getRevision(input.scope, row.revision.caseRevisionId!)
        if (fixedCase?.entityId !== input.caseId) continue
        try {
          items.push((await this.view(c, input.scope, input.caseId, identity.id, tx)).item)
        } catch (error) {
          if (
            !(error instanceof PlatformError) ||
            !['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED', 'VALIDATION_BLOCKED'].includes(error.code)
          )
            throw error
        }
      }
      const options = await tx.workItems!.assignees(input.scope)
      let canCreate = false,
        canCreateReasonCode: string | null = null,
        evaluationFingerprint: string | null = null,
        caseRevisionId: string | null = null
      if (input.evaluationRunId) {
        const fixed = await readDecisionReviewEvaluation(
          this.deps.decisions,
          c,
          { ...input, evaluationRunId: input.evaluationRunId },
          tx,
          'read',
        )
        evaluationFingerprint = fixed.document.fingerprint
        caseRevisionId = fixed.caseRevisionId
        try {
          await this.access(c, input.scope, tx, true)
          await readDecisionReviewEvaluation(
            this.deps.decisions,
            c,
            { ...input, evaluationRunId: input.evaluationRunId },
            tx,
            'process',
          )
          canCreate = true
        } catch (error) {
          if (
            !(error instanceof PlatformError) ||
            ![
              'FORBIDDEN',
              'VALIDATION_BLOCKED',
              'EVIDENCE_ACCESS_REVOKED',
              'ENGINE_VERSION_UNAVAILABLE',
              'STALE_REVISION',
            ].includes(error.code)
          )
            throw error
          canCreateReasonCode = error.code
        }
      }
      return {
        ...input.scope,
        caseId: input.caseId,
        evaluationRunId: input.evaluationRunId ?? null,
        evaluationFingerprint,
        caseRevisionId,
        canCreate,
        ...(input.contractVersion === 'token-supply-chain/1'
          ? { evaluationContractVersion: input.contractVersion, canCreateReasonCode }
          : {}),
        items,
        reviewerOptions: {
          roles: [...DECISION_REVIEW_OWNER_ROLES],
          users: options.users.filter((user) =>
            user.roles.some((role) =>
              DECISION_REVIEW_OWNER_ROLES.some((allowed) => allowed === role),
            ),
          ),
        },
        reviewedMeans: 'review_only' as const,
      }
    }
    const first = await this.deps.unitOfWork.readSnapshot((tx) => work(tx, c)),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        work(tx, { ...c, now: this.deps.requestNow?.() ?? c.now }),
      )
    if (canonicalJson(first) !== canonicalJson(second))
      throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
  async authorizeReplay(
    c: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      requestId: string
      state?: DecisionReviewState
      contractVersion?: 'token-supply-chain/1'
    },
    tx: ObservationTransactionalPorts,
  ) {
    await this.access(c, input.scope, tx, true)
    const { identity, revision } = await this.loaded(tx, input.scope, input.requestId)
    await this.commandFixed(c, input, revision, tx)
    if (input.state && ['reviewed', 'changes_requested', 'rejected'].includes(input.state))
      await this.qualified(c, revision, tx)
    else await this.author(c, revision, identity.createdBy, tx)
    if (input.state === 'submitted') {
      if (revision.fields.assigneeUserId)
        await tx.workItems!.requireActiveAssignee(
          input.scope,
          revision.fields.assigneeUserId,
          revision.fields.ownerRole,
        )
      if (revision.fields.supersedesRequestId) {
        const previous = await this.loaded(tx, input.scope, revision.fields.supersedesRequestId)
        await this.fixed(c, input.scope, input.caseId, previous.revision, tx, 'process')
        await this.author(c, previous.revision, previous.identity.createdBy, tx)
      }
    }
  }
  async create(
    c: RequestContext,
    input: CreateDecisionReviewInput,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      const pre = await this.access(c, input.scope, tx, true)
      await tx.workItems!.lockAssignmentUsers(input.scope, [
        pre.userId,
        ...(input.assigneeUserId ? [input.assigneeUserId] : []),
      ])
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      if (
        !input.reason.trim() ||
        input.reason.length > 2000 ||
        !DECISION_REVIEW_OWNER_ROLES.includes(input.ownerRole)
      )
        throw new PlatformError('VALIDATION_REQUIRED')
      if (input.assigneeUserId)
        await tx.workItems!.requireActiveAssignee(
          input.scope,
          input.assigneeUserId,
          input.ownerRole,
        )
      const fixed = await readDecisionReviewEvaluation(this.deps.decisions, c, input, tx, 'process')
      if (fixed.document.fingerprint !== input.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      if (input.supersedes) {
        const { identity, revision } = await this.loaded(
          tx,
          input.scope,
          input.supersedes.requestId,
        )
        await this.fixed(c, input.scope, input.caseId, revision, tx, 'process')
        await this.author(c, revision, identity.createdBy, tx)
        if (
          identity.currentRevisionId !== input.supersedes.expectedRevisionId ||
          identity.generation !== input.supersedes.expectedGeneration
        )
          throw new PlatformError('REVISION_CONFLICT')
        if (revision.evaluationRunId === fixed.id)
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        try {
          assertDecisionReviewTransition(revision.fields.state, 'superseded', true)
        } catch {
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        }
        if (input.initialState === 'submitted')
          await this.append(c, tx, revision, 'superseded', input.reason)
      }
      const id = this.deps.ids.next(),
        at = c.now.toISOString()
      await tx.workflow!.insert({
        ...input.scope,
        id,
        kind: 'review_request',
        naturalKey: `review-request:${id}`,
        currentRevisionId: null,
        generation: 0,
        createdBy: actor.userId,
        createdAt: at,
        updatedAt: at,
      })
      const unsigned: DecisionReviewRequestRevision = {
        ...input.scope,
        id: this.deps.ids.next(),
        entityId: id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: at,
        kind: 'review_request',
        caseRevisionId: fixed.caseRevisionId,
        evaluationRunId: fixed.id,
        decisionRecordId: null,
        syntheticDependency: fixed.document.result.syntheticDependency,
        fields: {
          state: input.initialState,
          ownerRole: input.ownerRole,
          assigneeUserId: input.assigneeUserId,
          reason: input.reason,
          supersedesRequestId: input.supersedes?.requestId ?? null,
        },
      }
      const revision = {
        ...unsigned,
        payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
      }
      if (
        !(await tx.workflow!.appendRevision(input.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.work(tx, revision)
      await this.audit(c, tx, revision, null)
      return this.view(c, input.scope, input.caseId, id, tx)
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async transition(
    c: RequestContext,
    input: TransitionDecisionReviewInput,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      const pre = await this.access(c, input.scope, tx, true)
      const { identity, revision } = await this.loaded(tx, input.scope, input.requestId)
      await tx.workItems!.lockAssignmentUsers(input.scope, [
        pre.userId,
        identity.createdBy,
        ...(revision.fields.assigneeUserId ? [revision.fields.assigneeUserId] : []),
      ])
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      await this.commandFixed(c, input, revision, tx)
      if (
        identity.currentRevisionId !== input.expectedRevisionId ||
        identity.generation !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (!input.reason.trim() || input.reason.length > 2000)
        throw new PlatformError('VALIDATION_REQUIRED')
      try {
        assertDecisionReviewTransition(revision.fields.state, input.state)
      } catch {
        throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
      }
      if (['reviewed', 'rejected', 'changes_requested'].includes(input.state))
        await this.qualified(c, revision, tx)
      else await this.author(c, revision, identity.createdBy, tx)
      if (input.state === 'submitted' && revision.fields.assigneeUserId)
        await tx.workItems!.requireActiveAssignee(
          input.scope,
          revision.fields.assigneeUserId,
          revision.fields.ownerRole as 'editor' | 'admin',
        )
      if (input.state === 'submitted' && revision.fields.supersedesRequestId) {
        const expected = input.supersededRequestExpectedHead
        if (!expected) throw new PlatformError('VALIDATION_REQUIRED')
        const previous = await this.loaded(tx, input.scope, revision.fields.supersedesRequestId)
        await this.fixed(c, input.scope, input.caseId, previous.revision, tx, 'process')
        await this.author(c, previous.revision, previous.identity.createdBy, tx)
        if (
          previous.revision.id !== expected.revisionId ||
          previous.identity.generation !== expected.generation
        )
          throw new PlatformError('REVISION_CONFLICT')
        if (previous.revision.evaluationRunId === revision.evaluationRunId)
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        try {
          assertDecisionReviewTransition(previous.revision.fields.state, 'superseded', true)
        } catch {
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        }
        await this.append(c, tx, previous.revision, 'superseded', input.reason)
      } else if (input.supersededRequestExpectedHead) throw new PlatformError('MALFORMED_REQUEST')
      await this.append(c, tx, revision, input.state, input.reason)
      return this.view(c, input.scope, input.caseId, input.requestId, tx)
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async assign(
    c: RequestContext,
    input: AssignDecisionReviewInput,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      const pre = await this.access(c, input.scope, tx, true)
      await tx.workItems!.lockAssignmentUsers(input.scope, [
        pre.userId,
        ...(input.assigneeUserId ? [input.assigneeUserId] : []),
      ])
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const { identity, revision } = await this.loaded(tx, input.scope, input.requestId)
      await this.commandFixed(c, input, revision, tx)
      await this.author(c, revision, identity.createdBy, tx)
      if (
        identity.currentRevisionId !== input.expectedRevisionId ||
        identity.generation !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (!['draft', 'submitted', 'changes_requested'].includes(revision.fields.state))
        throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
      if (
        !input.reason.trim() ||
        input.reason.length > 2000 ||
        !DECISION_REVIEW_OWNER_ROLES.includes(input.ownerRole)
      )
        throw new PlatformError('VALIDATION_REQUIRED')
      if (input.assigneeUserId)
        await tx.workItems!.requireActiveAssignee(
          input.scope,
          input.assigneeUserId,
          input.ownerRole,
        )
      await this.append(c, tx, revision, revision.fields.state, input.reason, {
        ownerRole: input.ownerRole,
        assigneeUserId: input.assigneeUserId,
      })
      return this.view(c, input.scope, input.caseId, input.requestId, tx)
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
