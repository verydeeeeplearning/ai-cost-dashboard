import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseTimestamp, assertEnterpriseUuid } from '@/domain/enterprise/context'
import {
  assertCustomerReviewScope,
  assertEmptyCustomerReview,
  assertEnterpriseCustomerReview,
  copyCustomerReviewPublicReferences,
  customerReviewObject,
  type EmptyCustomerReview,
  type EnterpriseCustomerReview,
} from '@/domain/enterprise/customer-review'
import type { EnterprisePublicReferenceRequest } from '../ports/public-evidence-reader'
import type {
  EnterpriseCustomerReviewUnitOfWork,
  EnterpriseCustomerReviewReadPorts,
} from '../ports/customer-review-unit-of-work'
import type { EnterpriseCustomerReviewCreation } from '../ports/customer-review-repository'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
  type EnterpriseEvidenceFixtureId,
} from '../evidence-demo-fixtures'

export interface CreateEnterpriseCustomerReviewInput {
  readonly scope: EnterpriseScope
  readonly fixtureId: EnterpriseEvidenceFixtureId
  readonly publicReferences?: readonly EnterprisePublicReferenceRequest[]
  readonly logicalCommandId: string
}
export interface CreateEnterpriseCustomerReviewDependencies {
  readonly unitOfWork: EnterpriseCustomerReviewUnitOfWork
  readonly hasher: Hasher
}
function fixture(id: EnterpriseEvidenceFixtureId) {
  if (!ENTERPRISE_EVIDENCE_FIXTURE_IDS.includes(id)) throw new PlatformError('VALIDATION_FAILED')
  return enterpriseEvidenceDemoFixture(id)
}
function assertContext(context: RequestContext): void {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  assertEnterpriseUuid(context.actor.userId, 'actorUserId')
  if (
    typeof context.requestId !== 'string' ||
    context.requestId.trim().length === 0 ||
    context.requestId.length > 200 ||
    !(context.now instanceof Date) ||
    !Number.isFinite(context.now.getTime())
  )
    throw new PlatformError('VALIDATION_FAILED')
  assertEnterpriseTimestamp(context.now.toISOString(), 'now')
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** 고객 연결은 보류하고 새 고객 입력서만 저장한다. 실제 자료·운영 승인·외부 연동을 생성하지 않는다. */
export class CreateEnterpriseCustomerReview {
  constructor(
    private readonly ids: IdGenerator,
    private readonly dependencies?: CreateEnterpriseCustomerReviewDependencies,
  ) {}
  prepare(
    fixtureId: EnterpriseEvidenceFixtureId,
    publicReferences: readonly EnterprisePublicReferenceRequest[] = [],
  ): EmptyCustomerReview {
    const source = fixture(fixtureId)
    const references = copyCustomerReviewPublicReferences(publicReferences)
    const prepared: EmptyCustomerReview = {
      id: this.ids.next(),
      revisionId: this.ids.next(),
      dataMode: 'customer',
      status: 'connection_deferred',
      customerConnection: 'CUSTOMER-01~03',
      derivedFrom: { fixtureRevisionId: source.fixtureRevisionId, relationship: 'audit_only' },
      internalValues: {},
      observations: [],
      publicReferences: references,
      requirements: source.requirements.map((need) => ({
        key: need.key,
        question: need.question,
        ownerRole: need.ownerRole,
        requiredFields: [...need.requiredFields],
        disposition: need.disposition,
        missingReason: '고객 자료는 미입수이며 실제 연결은 보류 중입니다.',
        fixed: null,
        status: 'missing',
      })),
      syntheticDependency: false,
    }
    assertEmptyCustomerReview(prepared)
    return prepared
  }
  /** 준비 계약의 기존 호출은 보존한다. 의존성 없이 실제 저장한 것으로 표시할 수 없다. */
  execute(): never
  execute(
    context: RequestContext,
    input: CreateEnterpriseCustomerReviewInput,
  ): Promise<EnterpriseCustomerReview>
  execute(
    context?: RequestContext,
    input?: CreateEnterpriseCustomerReviewInput,
  ): Promise<EnterpriseCustomerReview> {
    if (!context || !input || !this.dependencies)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    return this.create(context, input, this.dependencies)
  }
  private request(context: RequestContext, scope: EnterpriseScope) {
    return {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
  }
  private async references(
    tx: EnterpriseCustomerReviewReadPorts,
    context: RequestContext,
    scope: EnterpriseScope,
    review: Pick<EnterpriseCustomerReview, 'publicReferences'>,
  ): Promise<void> {
    for (const reference of review.publicReferences)
      await tx.publicReferences.requireLinkAccess({
        actor: context.actor,
        scope,
        reference,
        now: new Date(context.now),
        purpose: 'manual_reference_only',
      })
  }
  private async hash(
    review: Omit<EnterpriseCustomerReview, 'payloadHash'> | EnterpriseCustomerReview,
    hasher: Hasher,
  ) {
    const copy: Record<string, unknown> = { ...review }
    delete copy.payloadHash
    const hash = await hasher.sha256Hex(canonicalJson(copy))
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new PlatformError('INTEGRITY_VIOLATION')
    return hash
  }
  private async validate(
    review: EnterpriseCustomerReview,
    scope: EnterpriseScope,
    hasher: Hasher,
  ): Promise<void> {
    if (!same(review.organizationId, scope.organizationId) || review.dataMode !== scope.dataMode)
      throw new PlatformError('NOT_FOUND')
    try {
      assertEnterpriseCustomerReview(review)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if ((await this.hash(review, hasher)) !== review.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const sourceId = ENTERPRISE_EVIDENCE_FIXTURE_IDS.find(
      (id) => fixture(id).fixtureRevisionId === review.derivedFrom.fixtureRevisionId,
    )
    if (!sourceId) throw new PlatformError('INTEGRITY_VIOLATION')
    const requirements = fixture(sourceId).requirements.map((need) => ({
      key: need.key,
      question: need.question,
      ownerRole: need.ownerRole,
      requiredFields: [...need.requiredFields],
      disposition: need.disposition,
      missingReason: '고객 자료는 미입수이며 실제 연결은 보류 중입니다.',
      fixed: null,
      status: 'missing',
    }))
    if (canonicalJson(requirements) !== canonicalJson(review.requirements))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  private async postflight(
    context: RequestContext,
    scope: EnterpriseScope,
    review: EnterpriseCustomerReview,
  ) {
    const dependencies = this.dependencies
    if (!dependencies) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, scope))
      await this.references(tx, context, scope, review)
    })
  }
  private async create(
    context: RequestContext,
    input: CreateEnterpriseCustomerReviewInput,
    dependencies: CreateEnterpriseCustomerReviewDependencies,
  ): Promise<EnterpriseCustomerReview> {
    assertContext(context)
    customerReviewObject(
      input,
      ['scope', 'fixtureId', 'publicReferences', 'logicalCommandId'],
      'input',
    )
    assertCustomerReviewScope(input.scope)
    assertEnterpriseUuid(input.logicalCommandId, 'logicalCommandId')
    fixture(input.fixtureId)
    const scope = {
      organizationId: input.scope.organizationId.toLowerCase(),
      dataMode: 'customer' as const,
    }
    const publicReferences = copyCustomerReviewPublicReferences(input.publicReferences ?? [])
    const normalized = {
      scope,
      fixtureId: input.fixtureId,
      publicReferences,
      logicalCommandId: input.logicalCommandId.toLowerCase(),
    }
    const requestHash = await dependencies.hasher.sha256Hex(canonicalJson(normalized))
    if (!/^[a-f0-9]{64}$/.test(requestHash)) throw new PlatformError('INTEGRITY_VIOLATION')
    const requestContext = { ...context, now: new Date(context.now) }
    const review = await dependencies.unitOfWork.run(async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        ...this.request(requestContext, scope),
        action: 'enterprise.write',
      })
      if (requestContext.actor.kind !== 'user' || !same(actor.userId, requestContext.actor.userId))
        throw new PlatformError('NOT_FOUND')
      await tx.customerReviews.lockCommand(scope, actor.userId, normalized.logicalCommandId)
      const previous = await tx.customerReviews.findCreation(
        scope,
        actor.userId,
        normalized.logicalCommandId,
      )
      if (previous !== null) {
        this.creationScope(previous, scope, actor.userId, normalized.logicalCommandId)
        if (previous.requestHash !== requestHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.validate(previous.review, scope, dependencies.hasher)
        await this.references(tx, requestContext, scope, previous.review)
        return previous.review
      }
      await this.references(tx, requestContext, scope, { publicReferences })
      const value = {
        ...this.prepare(normalized.fixtureId, publicReferences),
        ...scope,
        schemaVersion: 1 as const,
        revisionNo: 1 as const,
        parentRevisionId: null,
        createdAt: requestContext.now.toISOString(),
        createdBy: actor.userId,
        resultState: 'not_evaluated' as const,
      }
      const created: EnterpriseCustomerReview = {
        ...value,
        payloadHash: await this.hash(value, dependencies.hasher),
      }
      await this.validate(created, scope, dependencies.hasher)
      if (await tx.customerReviews.getById(scope, created.id))
        throw new PlatformError('INTEGRITY_VIOLATION')
      await tx.customerReviews.insertCreation({
        ...scope,
        actorUserId: actor.userId,
        logicalCommandId: normalized.logicalCommandId,
        requestHash,
        review: created,
      })
      await tx.customerReviewAudit.append({
        action: 'enterprise.customer_review_created',
        organizationId: scope.organizationId,
        actor: { kind: 'user', userId: actor.userId },
        target: { type: 'enterprise_customer_review', id: created.id },
        requestId: requestContext.requestId,
        beforeRevisionId: null,
        afterRevisionId: created.revisionId,
        reason: null,
        occurredAt: new Date(requestContext.now),
        details: {
          fixtureRevisionId: created.derivedFrom.fixtureRevisionId,
          relationship: 'audit_only',
          dataMode: 'customer',
          status: 'connection_deferred',
          logicalCommandId: normalized.logicalCommandId,
        },
      })
      return created
    })
    await this.postflight(requestContext, scope, review)
    return structuredClone(review)
  }
  private creationScope(
    previous: EnterpriseCustomerReviewCreation,
    scope: EnterpriseScope,
    actorUserId: string,
    commandId: string,
  ) {
    if (
      !same(previous.organizationId, scope.organizationId) ||
      previous.dataMode !== scope.dataMode ||
      !same(previous.actorUserId, actorUserId) ||
      !same(previous.logicalCommandId, commandId)
    )
      throw new PlatformError('NOT_FOUND')
    if (
      typeof previous.review.createdBy !== 'string' ||
      !same(previous.review.createdBy, actorUserId)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (!/^[a-f0-9]{64}$/.test(previous.requestHash)) throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    id: string,
  ): Promise<EnterpriseCustomerReview> {
    assertContext(context)
    assertCustomerReviewScope(scope)
    assertEnterpriseUuid(id, 'id')
    const dependencies = this.dependencies
    if (!dependencies) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const review = await dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, scope))
      const value = await tx.customerReviews.getById(scope, id)
      if (!value) throw new PlatformError('NOT_FOUND')
      if (!same(value.id, id)) throw new PlatformError('NOT_FOUND')
      await this.validate(value, scope, dependencies.hasher)
      await this.references(tx, context, scope, value)
      return value
    })
    await this.postflight(context, scope, review)
    return structuredClone(review)
  }
}
