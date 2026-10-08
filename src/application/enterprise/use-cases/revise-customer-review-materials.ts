import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import {
  assertCustomerReviewScope,
  assertEnterpriseCustomerReview,
  customerReviewObject,
  type EnterpriseCustomerReview,
} from '@/domain/enterprise/customer-review'
import {
  assertCustomerReviewHash,
  assertCustomerReviewMaterialHead,
  assertCustomerReviewMaterialPeriod,
  assertCustomerReviewMaterialReference,
  assertCustomerReviewMaterialRevision,
  assertCustomerReviewEvaluationLink,
  assertCustomerReviewEvaluationRun,
  assertResolvedCustomerReviewMaterial,
  buildCustomerReviewMaterialRequirements,
  customerReviewMaterialSummary,
  sameCustomerReviewPeriod,
  type CustomerReviewMaterialReference,
  type CustomerReviewMaterialRevision,
  type CustomerReviewMaterialHead,
  type CustomerReviewEvaluationKind,
  type CustomerReviewEvaluationLink,
  type ResolvedCustomerReviewMaterial,
} from '@/domain/enterprise/customer-review-materials'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '../evidence-demo-fixtures'
import type {
  CustomerReviewMaterialUnitOfWork,
  CustomerReviewMaterialReadPorts,
  CustomerReviewMaterialWritePorts,
} from '../ports/customer-review-material-unit-of-work'
import type { CustomerReviewMaterialCommand } from '../ports/customer-review-material-repository'
export interface CustomerReviewMaterialDependencies {
  readonly unitOfWork: CustomerReviewMaterialUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
}
export interface ReviseCustomerReviewMaterialsInput {
  readonly scope: EnterpriseScope
  readonly reviewId: string
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
  readonly logicalCommandId: string
  readonly changes: readonly {
    readonly requirementKey: string
    readonly references: readonly CustomerReviewMaterialReference[]
  }[]
}
export interface EvaluateCustomerReviewMaterialsInput {
  readonly scope: EnterpriseScope
  readonly reviewId: string
  readonly materialRevisionId: string
  readonly expectedGeneration: number
  readonly evaluationKind: CustomerReviewEvaluationKind
  readonly logicalCommandId: string
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const integrity = (): never => {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
function contextCopy(context: RequestContext): RequestContext {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  assertEnterpriseUuid(context.actor.userId, 'actorUserId')
  if (
    typeof context.requestId !== 'string' ||
    !context.requestId.trim() ||
    context.requestId.length > 200 ||
    !(context.now instanceof Date) ||
    !Number.isFinite(context.now.getTime())
  )
    throw new PlatformError('VALIDATION_FAILED')
  return { ...context, now: new Date(context.now) }
}
async function digest(value: unknown, hasher: Hasher): Promise<string> {
  const hash = await hasher.sha256Hex(canonicalJson(value))
  assertCustomerReviewHash(hash)
  return hash
}
async function payloadHash(value: object, hasher: Hasher): Promise<string> {
  const body: Record<string, unknown> = { ...value }
  delete body.payloadHash
  return digest(body, hasher)
}
async function verifyHash(value: { readonly payloadHash: string }, hasher: Hasher): Promise<void> {
  if ((await payloadHash(value, hasher)) !== value.payloadHash) integrity()
}
function scopeCopy(scope: EnterpriseScope): EnterpriseScope {
  assertCustomerReviewScope(scope)
  return { organizationId: scope.organizationId.toLowerCase(), dataMode: 'customer' }
}
function requireScope(expected: EnterpriseScope, actual: EnterpriseScope): void {
  if (
    !same(expected.organizationId, actual.organizationId) ||
    expected.dataMode !== actual.dataMode
  )
    throw new PlatformError('NOT_FOUND')
}
function accessRequest(c: RequestContext, scope: EnterpriseScope, write = false) {
  return {
    actor: c.actor,
    organizationId: scope.organizationId,
    action: write ? ('enterprise.write' as const) : ('enterprise.read' as const),
  }
}
async function requireActor(
  tx: CustomerReviewMaterialReadPorts,
  c: RequestContext,
  scope: EnterpriseScope,
) {
  const actor = await tx.currentAccess.requireReadAccess(accessRequest(c, scope))
  if (c.actor.kind !== 'user' || !same(actor.userId, c.actor.userId))
    throw new PlatformError('NOT_FOUND')
  return actor
}
async function requireWriter(
  tx: CustomerReviewMaterialWritePorts,
  c: RequestContext,
  scope: EnterpriseScope,
) {
  const actor = await tx.currentAccess.requireWriteAccess(accessRequest(c, scope, true))
  if (c.actor.kind !== 'user' || !same(actor.userId, c.actor.userId))
    throw new PlatformError('NOT_FOUND')
  await requireActor(tx, c, scope)
  return actor
}
async function initialReview(
  tx: CustomerReviewMaterialReadPorts,
  c: RequestContext,
  scope: EnterpriseScope,
  id: string,
  hasher: Hasher,
): Promise<EnterpriseCustomerReview> {
  const value = await tx.customerReviews.getById(scope, id)
  if (!value || !same(value.id, id)) throw new PlatformError('NOT_FOUND')
  requireScope(scope, value)
  assertEnterpriseCustomerReview(value)
  await verifyHash(value, hasher)
  const fixtureId = ENTERPRISE_EVIDENCE_FIXTURE_IDS.find(
    (id) => 'DEMO-' + id + '-r1' === value.derivedFrom.fixtureRevisionId,
  )
  if (!fixtureId) integrity()
  const template = enterpriseEvidenceDemoFixture(fixtureId!).requirements
  if (
    canonicalJson(
      template.map((r) => ({
        key: r.key,
        disposition: r.disposition,
        requiredFields: r.requiredFields,
      })),
    ) !==
    canonicalJson(
      value.requirements.map((r) => ({
        key: r.key,
        disposition: r.disposition,
        requiredFields: r.requiredFields,
      })),
    )
  )
    integrity()
  for (const reference of value.publicReferences)
    await tx.publicReferences.requireLinkAccess({
      actor: c.actor,
      scope,
      reference,
      now: new Date(c.now),
      purpose: 'manual_reference_only',
    })
  return value
}
async function materialRevision(
  tx: CustomerReviewMaterialReadPorts,
  scope: EnterpriseScope,
  id: string,
  initial: EnterpriseCustomerReview,
  hasher: Hasher,
) {
  const value = await tx.reviewMaterials.getRevision(scope, id)
  if (!value || !same(value.id, id) || !same(value.reviewId, initial.id))
    throw new PlatformError('NOT_FOUND')
  requireScope(scope, value)
  assertCustomerReviewMaterialRevision(value)
  await verifyHash(value, hasher)
  if (
    !same(value.reviewRevisionId, initial.revisionId) ||
    canonicalJson(value.derivedFrom) !== canonicalJson(initial.derivedFrom) ||
    canonicalJson(value.publicReferences) !== canonicalJson(initial.publicReferences) ||
    canonicalJson(
      value.requirements.map((r) => ({
        key: r.key,
        disposition: r.disposition,
        requiredFields: r.requiredFields,
      })),
    ) !==
      canonicalJson(
        initial.requirements.map((r) => ({
          key: r.key,
          disposition: r.disposition,
          requiredFields: r.requiredFields,
        })),
      )
  )
    integrity()
  return value
}
async function currentMaterials(
  tx: CustomerReviewMaterialReadPorts,
  c: RequestContext,
  revision: CustomerReviewMaterialRevision,
  purpose: 'read' | 'process',
) {
  await requireActor(tx, c, revision)
  await tx.materialResolver.requireService(c, revision)
  for (const need of revision.requirements)
    for (const material of need.materials)
      await tx.materialResolver.requireCurrentUse(c, revision, material, purpose)
}
function commandCheck(
  value: CustomerReviewMaterialCommand,
  scope: EnterpriseScope,
  actor: string,
  logicalCommandId: string,
  kind: 'revision' | 'evaluation',
  reviewId: string,
  requestHash: string,
) {
  customerReviewObject(
    value,
    [
      'organizationId',
      'dataMode',
      'actorUserId',
      'logicalCommandId',
      'reviewId',
      'requestHash',
      'kind',
      'resultId',
    ],
    'command',
  )
  requireScope(scope, value)
  if (!same(value.actorUserId, actor) || !same(value.logicalCommandId, logicalCommandId))
    throw new PlatformError('NOT_FOUND')
  assertEnterpriseUuid(value.resultId, 'resultId')
  assertCustomerReviewHash(value.requestHash, 'requestHash')
  if (value.kind !== kind || !same(value.reviewId, reviewId) || value.requestHash !== requestHash)
    throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
}
function freshId(ids: IdGenerator, avoid: readonly string[]) {
  const id = ids.next().toLowerCase()
  assertEnterpriseUuid(id, 'newId')
  if (avoid.some((existing) => same(existing, id))) integrity()
  return id
}
function reviseInput(
  input: ReviseCustomerReviewMaterialsInput,
): ReviseCustomerReviewMaterialsInput {
  customerReviewObject(
    input,
    [
      'scope',
      'reviewId',
      'serviceId',
      'period',
      'expectedRevisionId',
      'expectedGeneration',
      'logicalCommandId',
      'changes',
    ],
    'input',
  )
  const scope = scopeCopy(input.scope)
  for (const field of ['reviewId', 'serviceId', 'logicalCommandId'] as const)
    assertEnterpriseUuid(input[field], field)
  assertCustomerReviewMaterialHead({
    revisionId: input.expectedRevisionId,
    generation: input.expectedGeneration,
  })
  assertCustomerReviewMaterialPeriod(input.period)
  if (!Array.isArray(input.changes) || input.changes.length === 0 || input.changes.length > 64)
    throw new PlatformError('VALIDATION_FAILED')
  const keys = new Set<string>()
  const changes = input.changes
    .map((change) => {
      customerReviewObject(change, ['requirementKey', 'references'], 'changes')
      if (
        typeof change.requirementKey !== 'string' ||
        !change.requirementKey.trim() ||
        change.requirementKey.length > 200 ||
        keys.has(change.requirementKey) ||
        !Array.isArray(change.references) ||
        change.references.length > 16
      )
        throw new PlatformError('VALIDATION_FAILED')
      keys.add(change.requirementKey)
      const seen = new Set<string>()
      const references = change.references
        .map((reference: CustomerReviewMaterialReference) => {
          assertCustomerReviewMaterialReference(reference)
          const fixed = {
            kind: reference.kind,
            revisionId: reference.revisionId.toLowerCase(),
            payloadHash: reference.payloadHash,
          }
          const key = fixed.kind + ':' + fixed.revisionId
          if (seen.has(key)) throw new PlatformError('VALIDATION_FAILED')
          seen.add(key)
          return fixed
        })
        .sort((a: CustomerReviewMaterialReference, b: CustomerReviewMaterialReference) =>
          (a.kind + ':' + a.revisionId).localeCompare(b.kind + ':' + b.revisionId, 'en'),
        )
      return { requirementKey: change.requirementKey, references }
    })
    .sort((a, b) => a.requirementKey.localeCompare(b.requirementKey, 'en'))
  return {
    ...input,
    scope,
    reviewId: input.reviewId.toLowerCase(),
    serviceId: input.serviceId.toLowerCase(),
    logicalCommandId: input.logicalCommandId.toLowerCase(),
    expectedRevisionId: input.expectedRevisionId?.toLowerCase() ?? null,
    period: {
      start: new Date(input.period.start).toISOString(),
      end: new Date(input.period.end).toISOString(),
      timeZone: input.period.timeZone,
    },
    changes,
  }
}
function evaluateInput(
  input: EvaluateCustomerReviewMaterialsInput,
): EvaluateCustomerReviewMaterialsInput {
  customerReviewObject(
    input,
    [
      'scope',
      'reviewId',
      'materialRevisionId',
      'expectedGeneration',
      'evaluationKind',
      'logicalCommandId',
    ],
    'input',
  )
  const scope = scopeCopy(input.scope)
  for (const field of ['reviewId', 'materialRevisionId', 'logicalCommandId'] as const)
    assertEnterpriseUuid(input[field], field)
  assertCustomerReviewMaterialHead({
    revisionId: input.materialRevisionId,
    generation: input.expectedGeneration,
  })
  if (!['tca', 'economic'].includes(input.evaluationKind))
    throw new PlatformError('VALIDATION_FAILED')
  return {
    ...input,
    scope,
    reviewId: input.reviewId.toLowerCase(),
    materialRevisionId: input.materialRevisionId.toLowerCase(),
    logicalCommandId: input.logicalCommandId.toLowerCase(),
  }
}
async function headMatches(
  tx: CustomerReviewMaterialReadPorts,
  scope: EnterpriseScope,
  reviewId: string,
  expected: CustomerReviewMaterialHead,
) {
  const head = await tx.reviewMaterials.getHead(scope, reviewId)
  assertCustomerReviewMaterialHead(head)
  if (
    head.generation !== expected.generation ||
    head.revisionId?.toLowerCase() !== expected.revisionId?.toLowerCase()
  )
    throw new PlatformError('STALE_REVISION', undefined, { details: { currentHead: head } })
  return head
}

/** 초기 문서를 보존하고 제출한 고정 자료만으로 별도 불변 revision을 만든다. */
export class ReviseCustomerReviewMaterials {
  constructor(private readonly dependencies: CustomerReviewMaterialDependencies) {}
  /** HTTP 멱등 replay도 같은 tx의 native 명령과 현재 write/process를 확인한다. */
  async authorizeReplay(
    context: RequestContext,
    input: ReviseCustomerReviewMaterialsInput,
    tx: CustomerReviewMaterialWritePorts,
  ): Promise<void> {
    const c = contextCopy(context),
      normalized = reviseInput(input),
      d = this.dependencies
    const actor = await requireWriter(tx, c, normalized.scope)
    await tx.reviewMaterials.lockCommand(
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
    )
    const previous = await tx.reviewMaterials.findCommand(
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
    )
    if (!previous) integrity()
    commandCheck(
      previous!,
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
      'revision',
      normalized.reviewId,
      await digest({ kind: 'revision', ...normalized }, d.hasher),
    )
    const initial = await initialReview(tx, c, normalized.scope, normalized.reviewId, d.hasher)
    const material = await materialRevision(
      tx,
      normalized.scope,
      previous!.resultId,
      initial,
      d.hasher,
    )
    if (!same(material.createdBy, actor.userId)) integrity()
    await currentMaterials(tx, c, material, 'process')
    await this.postflight(c, normalized.scope, material, 'process')
  }

  async execute(
    context: RequestContext,
    input: ReviseCustomerReviewMaterialsInput,
    transaction?: CustomerReviewMaterialWritePorts | null,
  ): Promise<CustomerReviewMaterialRevision> {
    const c = contextCopy(context),
      normalized = reviseInput(input),
      d = this.dependencies
    const requestHash = await digest({ kind: 'revision', ...normalized }, d.hasher)
    const work = async (tx: CustomerReviewMaterialWritePorts) => {
      const actor = await requireWriter(tx, c, normalized.scope)
      await tx.reviewMaterials.lockCommand(
        normalized.scope,
        actor.userId,
        normalized.logicalCommandId,
      )
      const previous = await tx.reviewMaterials.findCommand(
        normalized.scope,
        actor.userId,
        normalized.logicalCommandId,
      )
      const initial = await initialReview(tx, c, normalized.scope, normalized.reviewId, d.hasher)
      if (previous) {
        commandCheck(
          previous,
          normalized.scope,
          actor.userId,
          normalized.logicalCommandId,
          'revision',
          normalized.reviewId,
          requestHash,
        )
        const revision = await materialRevision(
          tx,
          normalized.scope,
          previous.resultId,
          initial,
          d.hasher,
        )
        if (!same(revision.createdBy, actor.userId)) integrity()
        await currentMaterials(tx, c, revision, 'process')
        return revision
      }
      await tx.reviewMaterials.lockHead(normalized.scope, normalized.reviewId)
      const expected = {
        revisionId: normalized.expectedRevisionId,
        generation: normalized.expectedGeneration,
      }
      await headMatches(tx, normalized.scope, normalized.reviewId, expected)
      const prior = expected.revisionId
        ? await materialRevision(tx, normalized.scope, expected.revisionId, initial, d.hasher)
        : null
      if (
        prior &&
        (prior.generation !== expected.generation ||
          !same(prior.serviceId, normalized.serviceId) ||
          !sameCustomerReviewPeriod(prior.period, normalized.period))
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const target = {
        ...normalized.scope,
        serviceId: normalized.serviceId,
        period: normalized.period,
      }
      await tx.materialResolver.requireService(c, target)
      const bindings = new Map<string, readonly CustomerReviewMaterialReference[]>(
        prior?.requirements.map((r) => [r.key, r.materials.map((m) => m.reference)]) ?? [],
      )
      for (const change of normalized.changes) {
        const need = initial.requirements.find((r) => r.key === change.requirementKey)
        if (!need || need.disposition !== 'required') throw new PlatformError('VALIDATION_FAILED')
        bindings.set(need.key, change.references)
      }
      const resolved = new Map<string, ResolvedCustomerReviewMaterial[]>()
      for (const need of initial.requirements) {
        const materials: ResolvedCustomerReviewMaterial[] = []
        for (const reference of bindings.get(need.key) ?? []) {
          const value = await tx.materialResolver.resolve(c, target, reference)
          assertResolvedCustomerReviewMaterial(value)
          requireScope(normalized.scope, value)
          if (
            canonicalJson(value.reference) !== canonicalJson(reference) ||
            !same(value.serviceId, normalized.serviceId) ||
            !sameCustomerReviewPeriod(value.period, normalized.period)
          )
            throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
          if (value.providedFields.some((proof) => !need.requiredFields.includes(proof.field)))
            throw new PlatformError('VALIDATION_FAILED')
          await tx.materialResolver.requireCurrentUse(c, target, value, 'process')
          materials.push(value)
        }
        resolved.set(need.key, materials)
      }
      const requirements = buildCustomerReviewMaterialRequirements(initial.requirements, resolved)
      const id = freshId(d.ids, [initial.id, initial.revisionId, ...(prior ? [prior.id] : [])])
      if (
        (await tx.reviewMaterials.getRevision(normalized.scope, id)) ||
        (await tx.reviewMaterials.getEvaluationLink(normalized.scope, id))
      )
        integrity()
      const body = {
        ...normalized.scope,
        format: 'ai-cost-dashboard/customer-review-materials' as const,
        schemaVersion: 1 as const,
        id,
        reviewId: initial.id,
        reviewRevisionId: initial.revisionId,
        parentRevisionId: expected.revisionId,
        generation: expected.generation + 1,
        serviceId: normalized.serviceId,
        period: normalized.period,
        derivedFrom: initial.derivedFrom,
        publicReferences: initial.publicReferences,
        requirements,
        ...customerReviewMaterialSummary(requirements),
        approvalState: 'not_approved' as const,
        customerConnection: 'CUSTOMER-01~05' as const,
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
      }
      const revision: CustomerReviewMaterialRevision = {
        ...body,
        payloadHash: await payloadHash(body, d.hasher),
      }
      assertCustomerReviewMaterialRevision(revision)
      await tx.reviewMaterials.insertRevision(revision)
      if (
        !(await tx.reviewMaterials.compareAndSwapHead(
          normalized.scope,
          normalized.reviewId,
          expected,
          { revisionId: id, generation: revision.generation },
        ))
      )
        throw new PlatformError('STALE_REVISION')
      await tx.reviewMaterials.insertCommand({
        ...normalized.scope,
        actorUserId: actor.userId,
        logicalCommandId: normalized.logicalCommandId,
        reviewId: initial.id,
        requestHash,
        kind: 'revision',
        resultId: id,
      })
      await tx.materialAudit.append({
        action: 'enterprise.customer_review_materials_revised',
        organizationId: normalized.scope.organizationId,
        actor: { kind: 'user', userId: actor.userId },
        target: { type: 'enterprise_customer_review', id: initial.id },
        requestId: c.requestId,
        beforeRevisionId: prior?.id ?? initial.revisionId,
        afterRevisionId: id,
        reason: null,
        occurredAt: new Date(c.now),
        details: {
          logicalCommandId: normalized.logicalCommandId,
          reviewRevisionId: initial.revisionId,
          materialManifestHash: revision.payloadHash,
          generation: revision.generation,
          relationship: 'audit_only',
          syntheticDependency: revision.syntheticDependency,
        },
      })
      return revision
    }
    const result = transaction ? await work(transaction) : await d.unitOfWork.run(work)
    await this.postflight(c, normalized.scope, result, 'process')
    return structuredClone(result)
  }

  /** 외부 mutation tx가 commit한 뒤 실제 저장 문서와 현재 신규 처리 권리를 다시 검사한다. */
  async authorizeResponse(
    context: RequestContext,
    scope: EnterpriseScope,
    reviewId: string,
    revisionId: string,
  ): Promise<CustomerReviewMaterialRevision> {
    const result = await this.read(context, scope, reviewId, revisionId)
    await this.postflight(contextCopy(context), scopeCopy(scope), result, 'process')
    return result
  }
  private async postflight(
    c: RequestContext,
    scope: EnterpriseScope,
    result: CustomerReviewMaterialRevision,
    purpose: 'read' | 'process' = 'read',
  ) {
    const d = this.dependencies
    await d.unitOfWork.readSnapshot(async (tx) => {
      await requireActor(tx, c, scope)
      const initial = await initialReview(tx, c, scope, result.reviewId, d.hasher)

      const stored =
        purpose === 'process'
          ? result
          : await materialRevision(tx, scope, result.id, initial, d.hasher)
      assertCustomerReviewMaterialRevision(stored)
      await verifyHash(stored, d.hasher)

      if (canonicalJson(stored) !== canonicalJson(result)) integrity()
      if (purpose === 'process')
        await tx.currentAccess.requireReadAccess(accessRequest(c, scope, true))
      await currentMaterials(tx, c, stored, purpose)
    })
  }
  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    reviewId: string,
    revisionId: string,
  ): Promise<CustomerReviewMaterialRevision> {
    const c = contextCopy(context),
      normalized = scopeCopy(scope),
      d = this.dependencies
    assertEnterpriseUuid(reviewId, 'reviewId')
    assertEnterpriseUuid(revisionId, 'revisionId')
    const result = await d.unitOfWork.readSnapshot(async (tx) => {
      await requireActor(tx, c, normalized)
      const initial = await initialReview(tx, c, normalized, reviewId, d.hasher)
      const value = await materialRevision(tx, normalized, revisionId, initial, d.hasher)
      await currentMaterials(tx, c, value, 'read')
      return value
    })
    await this.postflight(c, normalized, result)
    return structuredClone(result)
  }
}

export class EvaluateCustomerReviewMaterials {
  constructor(private readonly dependencies: CustomerReviewMaterialDependencies) {}
  async authorizeReplay(
    context: RequestContext,
    input: EvaluateCustomerReviewMaterialsInput,
    tx: CustomerReviewMaterialWritePorts,
  ): Promise<void> {
    const c = contextCopy(context),
      normalized = evaluateInput(input),
      d = this.dependencies
    const actor = await requireWriter(tx, c, normalized.scope)
    await tx.reviewMaterials.lockCommand(
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
    )
    const previous = await tx.reviewMaterials.findCommand(
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
    )
    if (!previous) integrity()
    commandCheck(
      previous!,
      normalized.scope,
      actor.userId,
      normalized.logicalCommandId,
      'evaluation',
      normalized.reviewId,
      await digest({ kind: 'evaluation', ...normalized }, d.hasher),
    )
    const { link, material } = await this.readLink(
      tx,
      c,
      normalized.scope,
      normalized.reviewId,
      previous!.resultId,
    )
    if (!same(link.createdBy, actor.userId)) integrity()
    await currentMaterials(tx, c, material, 'process')
    await this.postflight(c, normalized.scope, link, 'process')
  }

  private async readLink(
    tx: CustomerReviewMaterialReadPorts,
    c: RequestContext,
    scope: EnterpriseScope,
    reviewId: string,
    id: string,
  ) {
    const d = this.dependencies,
      initial = await initialReview(tx, c, scope, reviewId, d.hasher)
    const link = await tx.reviewMaterials.getEvaluationLink(scope, id)
    if (!link || !same(link.id, id) || !same(link.reviewId, reviewId))
      throw new PlatformError('NOT_FOUND')
    requireScope(scope, link)
    const material = await materialRevision(tx, scope, link.materialRevisionId, initial, d.hasher)
    assertCustomerReviewEvaluationLink(link, material)
    await verifyHash(link, d.hasher)
    await currentMaterials(tx, c, material, 'read')
    const saved = await tx.evaluationDispatcher.readFixed(c, scope, link.run.runId)
    if (!saved) integrity()
    assertCustomerReviewEvaluationRun(saved!, material)
    if (canonicalJson(saved) !== canonicalJson(link.run)) integrity()
    return { link, material }
  }
  async execute(
    context: RequestContext,
    input: EvaluateCustomerReviewMaterialsInput,
    transaction?: CustomerReviewMaterialWritePorts | null,
  ): Promise<CustomerReviewEvaluationLink> {
    const c = contextCopy(context),
      normalized = evaluateInput(input),
      d = this.dependencies
    const requestHash = await digest({ kind: 'evaluation', ...normalized }, d.hasher)
    const work = async (tx: CustomerReviewMaterialWritePorts) => {
      const actor = await requireWriter(tx, c, normalized.scope)
      await tx.reviewMaterials.lockCommand(
        normalized.scope,
        actor.userId,
        normalized.logicalCommandId,
      )
      const previous = await tx.reviewMaterials.findCommand(
        normalized.scope,
        actor.userId,
        normalized.logicalCommandId,
      )
      if (previous) {
        commandCheck(
          previous,
          normalized.scope,
          actor.userId,
          normalized.logicalCommandId,
          'evaluation',
          normalized.reviewId,
          requestHash,
        )
        const { link, material } = await this.readLink(
          tx,
          c,
          normalized.scope,
          normalized.reviewId,
          previous.resultId,
        )
        if (!same(link.createdBy, actor.userId)) integrity()
        await currentMaterials(tx, c, material, 'process')
        return link
      }
      await tx.reviewMaterials.lockHead(normalized.scope, normalized.reviewId)
      await headMatches(tx, normalized.scope, normalized.reviewId, {
        revisionId: normalized.materialRevisionId,
        generation: normalized.expectedGeneration,
      })
      const initial = await initialReview(tx, c, normalized.scope, normalized.reviewId, d.hasher)
      const material = await materialRevision(
        tx,
        normalized.scope,
        normalized.materialRevisionId,
        initial,
        d.hasher,
      )
      if (material.generation !== normalized.expectedGeneration) integrity()
      await currentMaterials(tx, c, material, 'process')
      const avoid = [initial.id, initial.revisionId, material.id]
      const id = freshId(d.ids, avoid),
        runId = freshId(d.ids, [...avoid, id])
      if (
        (await tx.reviewMaterials.getEvaluationLink(normalized.scope, id)) ||
        (await tx.reviewMaterials.getRevision(normalized.scope, id)) ||
        (await tx.evaluationDispatcher.readFixed(c, normalized.scope, runId))
      )
        integrity()
      const run = await tx.evaluationDispatcher.freeze(c, {
        runId,
        evaluationKind: normalized.evaluationKind,
        material,
      })
      assertCustomerReviewEvaluationRun(run, material)
      if (!same(run.runId, runId) || run.evaluationKind !== normalized.evaluationKind) integrity()
      const saved = await tx.evaluationDispatcher.readFixed(c, normalized.scope, runId)
      if (!saved || canonicalJson(saved) !== canonicalJson(run)) integrity()
      const body = {
        ...normalized.scope,
        format: 'ai-cost-dashboard/customer-review-evaluation-link' as const,
        schemaVersion: 1 as const,
        id,
        reviewId: initial.id,
        reviewRevisionId: initial.revisionId,
        materialRevisionId: material.id,
        materialManifestHash: material.payloadHash,
        run,
        resultLabel: material.syntheticDependency
          ? ('synthetic_dependent' as const)
          : ('customer_input' as const),
        approvalState: 'not_approved' as const,
        customerConnection: 'CUSTOMER-01~05' as const,
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
      }
      const link: CustomerReviewEvaluationLink = {
        ...body,
        payloadHash: await payloadHash(body, d.hasher),
      }
      assertCustomerReviewEvaluationLink(link, material)
      await tx.reviewMaterials.insertEvaluationLink(link)
      await tx.reviewMaterials.insertCommand({
        ...normalized.scope,
        actorUserId: actor.userId,
        logicalCommandId: normalized.logicalCommandId,
        reviewId: initial.id,
        requestHash,
        kind: 'evaluation',
        resultId: id,
      })
      await tx.materialAudit.append({
        action: 'enterprise.customer_review_evaluated',
        organizationId: normalized.scope.organizationId,
        actor: { kind: 'user', userId: actor.userId },
        target: { type: 'enterprise_customer_review_evaluation', id },
        requestId: c.requestId,
        beforeRevisionId: null,
        afterRevisionId: id,
        reason: null,
        occurredAt: new Date(c.now),
        details: {
          logicalCommandId: normalized.logicalCommandId,
          reviewId: initial.id,
          reviewRevisionId: initial.revisionId,
          materialRevisionId: material.id,
          materialManifestHash: material.payloadHash,
          runId,
          inputHash: run.inputHash,
          resultHash: run.resultHash,
          engineVersion: run.engineVersion,
          syntheticDependency: run.syntheticDependency,
        },
      })
      return link
    }
    const result = transaction ? await work(transaction) : await d.unitOfWork.run(work)
    await this.postflight(c, normalized.scope, result, 'process')
    return structuredClone(result)
  }

  async authorizeResponse(
    context: RequestContext,
    scope: EnterpriseScope,
    reviewId: string,
    linkId: string,
  ): Promise<CustomerReviewEvaluationLink> {
    const result = await this.read(context, scope, reviewId, linkId)
    await this.postflight(contextCopy(context), scopeCopy(scope), result, 'process')
    return result
  }
  private async postflight(
    c: RequestContext,
    scope: EnterpriseScope,
    link: CustomerReviewEvaluationLink,
    purpose: 'read' | 'process' = 'read',
  ) {
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await requireActor(tx, c, scope)
      if (purpose === 'process') {
        const initial = await initialReview(tx, c, scope, link.reviewId, this.dependencies.hasher)
        const material = await materialRevision(
          tx,
          scope,
          link.materialRevisionId,
          initial,
          this.dependencies.hasher,
        )
        assertCustomerReviewEvaluationLink(link, material)
        await verifyHash(link, this.dependencies.hasher)
        await tx.currentAccess.requireReadAccess(accessRequest(c, scope, true))
        await currentMaterials(tx, c, material, 'process')
      } else {
        const saved = await this.readLink(tx, c, scope, link.reviewId, link.id)
        if (canonicalJson(saved.link) !== canonicalJson(link)) integrity()
      }
    })
  }
  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    reviewId: string,
    linkId: string,
  ): Promise<CustomerReviewEvaluationLink> {
    const c = contextCopy(context),
      normalized = scopeCopy(scope)
    assertEnterpriseUuid(reviewId, 'reviewId')
    assertEnterpriseUuid(linkId, 'linkId')
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await requireActor(tx, c, normalized)
      return (await this.readLink(tx, c, normalized, reviewId, linkId)).link
    })
    await this.postflight(c, normalized, result)
    return structuredClone(result)
  }
}
