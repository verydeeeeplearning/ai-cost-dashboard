import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ApprovalRecord,
  ChangeSetRecord,
  ChangeSetRevisionRecord,
} from '@/application/platform/ports/change-sets'
import type { ReleaseCompiler } from '@/application/platform/ports/release-compiler'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'
import {
  priceChangesOf,
  throughputChangesOf,
  definitionChangesOf,
} from '@/domain/platform/publication/catalog-changes'
import { assertExpectedRevision } from '@/domain/platform/publication/change-set'
import { assertPublishable } from '@/domain/platform/publication/release-pointer'
import { requirePublisher } from './approve-change-set'
import {
  organizationIdOf,
  publisherOf,
  requireChangeSet,
  requireCurrentRevision,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'
import {
  buildNextPrices,
  buildNextThroughput,
  editBaseReleaseIdOf,
  readEditBase,
  buildNextModelIdentities,
  type NextModelIdentities,
} from './next-release'

export interface PublishCatalogReleaseRequest {
  readonly changeSetId: string
  readonly expectedRevisionId: string
  /** 요청자가 화면에서 본 같은 범위의 현재 버전이다. 조직 계약을 처음 발행하면 null이다. */
  readonly expectedCurrentReleaseId: string | null
}

export interface PublicationResultDto {
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly changeSetId: string
  readonly previousReleaseId: string | null
  readonly itemCount: number
  readonly publishedAt: string
  /** 이미 발행한 변경 세트의 요청을 다시 받았으면 true다. */
  readonly replayed: boolean
}

export interface PublishCatalogReleaseDependencies extends ChangeSetDependencies {
  readonly compiler: ReleaseCompiler
}

/** 트랜잭션 밖에서 만든 다음 버전의 문서와 항목이다. 저장할 때 개정·승인·포인터를 다시 확인한다. */
export interface PreparedPublication {
  readonly modelIdentity: NextModelIdentities
  readonly request: PublishCatalogReleaseRequest
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
  readonly currency: string
  readonly verification: 'unverified' | 'verified'
  readonly releaseDocument: unknown
  readonly releaseHash: string
  readonly modelCatalogDocument: unknown
  readonly catalogHash: string
  readonly newRevisions: readonly PriceRevision[]
  /** 아직 저장하지 않은 새 성능 곡선 개정이다(2C 5-5). */
  readonly newThroughputRevisions: readonly ThroughputRevision[]
  readonly items: readonly { readonly revisionId: string; readonly logicalKey: string }[]
}

const MAX_TITLE_LENGTH = 200

/** 발행 릴리스 ID다. 변경 개정마다 1개이므로, 같은 발행 요청을 다시 보내도 같은 ID를 만든다. */
function releaseIdOf(date: string, revisionId: string): string {
  return `pub-${date.replaceAll('-', '')}-${revisionId.replaceAll('-', '').slice(0, 12)}`
}

/**
 * 승인한 변경 세트를 발행한다(UC11). 트랜잭션 밖에서 다음 버전의 릴리스·모델 목록 문서를 컴파일하고, 저장할 때 발행
 * 권한, 승인과 승인자의 현재 권한, 기대한 현재 버전을 다시 확인한다. 항목 개정·릴리스·모델 목록·manifest·항목·
 * 포인터·후보 상태·감사를 한 트랜잭션에 저장하므로, 중간에 실패하면 아무것도 남지 않는다.
 */
export class PublishCatalogRelease {
  constructor(private readonly dependencies: PublishCatalogReleaseDependencies) {}

  async prepare(
    context: RequestContext,
    request: PublishCatalogReleaseRequest,
  ): Promise<PreparedPublication> {
    const date = context.now.toISOString().slice(0, 10)
    const read = await this.dependencies.unitOfWork.run(async (tx) => {
      const header = await requireChangeSet(tx, context, request.changeSetId, false)
      requirePublisher(context, header)
      const revision = await requireCurrentRevision(tx, header)
      const base = await readEditBase(tx, header)
      const next = await buildNextPrices(
        tx,
        header,
        base.prices,
        priceChangesOf(revision.changes),
        this.dependencies,
      )
      const throughput = await buildNextThroughput(
        tx,
        header,
        base.throughput,
        throughputChangesOf(revision.changes),
        this.dependencies,
      )
      const modelIdentity = await buildNextModelIdentities(
        tx,
        header,
        definitionChangesOf(revision.changes).filter((change) => change.action === 'upsert_model'),
        this.dependencies,
      )
      return { header, revision, base, next, throughput, modelIdentity }
    })
    const { header, revision, base, next, throughput, modelIdentity } = read
    if (context.actor.kind !== 'user' && definitionChangesOf(revision.changes).length > 0)
      throw new PlatformError('FORBIDDEN')
    const releaseId = releaseIdOf(date, revision.id)
    const title = (header.note ?? `가격 발행 ${date}`).slice(0, MAX_TITLE_LENGTH)
    const compiled = await this.dependencies.compiler.compile({
      baseReleaseId: header.baseReleaseId,
      releaseId,
      scope: header.scope,
      basePublicReleaseId: header.basePublicReleaseId,
      contractPolicy: header.contractPolicy,
      definitionChanges: definitionChangesOf(revision.changes),
      valuationDate: date,
      prices: next.prices,
      carriedRevisionIds: [
        ...base.carried
          .filter((item) => !item.logicalKey.startsWith('model:'))
          .map((item) => item.revisionId),
        ...modelIdentity.models.map((model) => model.id),
        ...throughput.revisions.map((item) => item.id),
      ],
      modelIdentity,
      inheritedDefinitionReleaseId: header.inheritedContractReleaseId,
      title,
      priceAsOf: date,
    })
    if (!compiled.ok) throw new PlatformError('VALIDATION_STALE', compiled.detail)
    const document = compiled.release.releaseDocument as {
      readonly currency: string
      readonly verification: 'unverified' | 'verified'
    }
    return {
      request,
      releaseId,
      title,
      priceAsOf: date,
      currency: document.currency,
      verification: document.verification,
      releaseDocument: compiled.release.releaseDocument,
      releaseHash: await contentHash(compiled.release.releaseDocument, this.dependencies.hasher),
      modelCatalogDocument: compiled.release.modelCatalogDocument,
      catalogHash: await contentHash(
        compiled.release.modelCatalogDocument,
        this.dependencies.hasher,
      ),
      newRevisions: next.newRevisions,
      newThroughputRevisions: throughput.newRevisions,
      modelIdentity,
      items: [
        ...next.prices.map((price) => ({ revisionId: price.id, logicalKey: price.logicalKey })),
        ...throughput.revisions.map((curve) => ({
          revisionId: curve.id,
          logicalKey: curve.logicalKey,
        })),
        ...base.carried.filter((item) => !item.logicalKey.startsWith('model:')),
        ...modelIdentity.models.map((model) => ({
          revisionId: model.id,
          logicalKey: model.logicalKey,
        })),
      ],
    }
  }

  execute(
    context: RequestContext,
    prepared: PreparedPublication,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<PublicationResultDto> {
    if (transaction) return this.publish(context, prepared, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.publish(context, prepared, tx))
  }

  private async publish(
    context: RequestContext,
    prepared: PreparedPublication,
    tx: CatalogTransactionalPorts,
  ): Promise<PublicationResultDto> {
    const publisher = publisherOf(context)
    const { request } = prepared
    const header = await requireChangeSet(tx, context, request.changeSetId, true)
    requirePublisher(context, header)
    assertExpectedRevision(header.currentRevisionId, request.expectedRevisionId)
    const revision = await requireCurrentRevision(tx, header)
    if (header.status === 'published') {
      const published = await tx.publications.findReleaseByRevision(revision.id)
      if (published === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        releaseId: published.releaseId,
        scope: published.scope,
        changeSetId: header.id,
        previousReleaseId: null,
        itemCount: prepared.items.length,
        publishedAt: published.publishedAt.toISOString(),
        replayed: true,
      }
    }
    const approval = await tx.changeSets.findApproval(revision.id)
    const head = await tx.publications.lockHead(header.scope)
    assertPublishable({
      status: header.status,
      approvalMatchesRevision:
        approval !== null &&
        approval.contentHash === revision.contentHash &&
        approval.validationHash === revision.validationHash,
      approverStillAuthorized:
        approval !== null && (await this.approverAuthorized(tx, header, revision, approval)),
      currentHeadReleaseId: head?.currentReleaseId ?? null,
      expectedCurrentReleaseId: request.expectedCurrentReleaseId,
      editBaseReleaseId: editBaseReleaseIdOf(header),
    })

    for (const price of prepared.newRevisions) {
      const existing = await tx.publications.findPriceRevision(
        header.scope,
        price.logicalKey,
        price.contentHash,
      )
      if (existing !== null && existing !== price.id)
        throw new PlatformError('REVISION_CONFLICT', '같은 가격 개정이 먼저 저장되었다.')
      if (existing === null)
        await tx.publications.insertPriceRevision(price, publisher, context.now)
    }
    for (const curve of prepared.newThroughputRevisions) {
      const existing = await tx.publications.findThroughputRevision(
        header.scope,
        curve.logicalKey,
        curve.contentHash,
      )
      if (existing !== null && existing !== curve.id)
        throw new PlatformError('REVISION_CONFLICT', '같은 성능 곡선 개정이 먼저 저장되었다.')
      if (existing === null)
        await tx.publications.insertThroughputRevision(curve, publisher, context.now)
    }
    if (
      prepared.modelIdentity.newModels.length > 0 ||
      prepared.modelIdentity.newAliases.length > 0
    ) {
      if (publisher.kind !== 'user') throw new PlatformError('FORBIDDEN')
      for (const model of prepared.modelIdentity.newModels) {
        const existing = await tx.publications.findModelRevision(
          model.scope,
          model.logicalKey,
          model.contentHash,
        )
        if (existing !== null && existing !== model.id) throw new PlatformError('REVISION_CONFLICT')
        if (existing === null)
          await tx.publications.insertModelRevision(
            model,
            approval!.approverId ?? publisher.userId,
            context.now,
          )
      }
      for (const alias of prepared.modelIdentity.newAliases) {
        const existing = await tx.publications.findModelAlias(alias, alias.modelRevisionId)
        if (existing !== null && existing.id !== alias.id)
          throw new PlatformError('REVISION_CONFLICT')
        if (existing === null)
          await tx.publications.insertModelAlias(
            alias,
            approval!.approverId ?? publisher.userId,
            context.now,
          )
      }
    }
    await tx.publications.insertRelease({
      releaseId: prepared.releaseId,
      scope: header.scope,
      title: prepared.title,
      currency: prepared.currency,
      priceAsOf: prepared.priceAsOf,
      verification: prepared.verification,
      releaseDocument: prepared.releaseDocument,
      releaseHash: prepared.releaseHash,
      modelCatalogDocument: prepared.modelCatalogDocument,
      catalogHash: prepared.catalogHash,
      basePublicReleaseId: header.basePublicReleaseId,
      contractPolicy: header.contractPolicy,
      changeSetRevisionId: revision.id,
      approvalId: approval!.id,
      items: prepared.items,
      publishedBy: publisher,
      publishedAt: context.now,
      ...(prepared.modelIdentity.models.length === 0
        ? {}
        : { modelIdentity: prepared.modelIdentity }),
    })
    await tx.publications.moveHead(
      header.scope,
      prepared.releaseId,
      head,
      publisher.kind === 'user' ? publisher.userId : null,
      context.now,
    )
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'published',
      updatedAt: context.now,
    })
    await tx.publications.includeCandidates(revision.candidateIds)
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.published',
        targetId: header.id,
        details: {
          releaseId: prepared.releaseId,
          // 조직 계약의 첫 발행처럼 이전 버전이 없으면 빈 문자열로 기록한다.
          previousReleaseId: head?.currentReleaseId ?? '',
          items: prepared.items.length,
        },
      },
      tx.audit,
    )
    return {
      releaseId: prepared.releaseId,
      scope: header.scope,
      changeSetId: header.id,
      previousReleaseId: head?.currentReleaseId ?? null,
      itemCount: prepared.items.length,
      publishedAt: context.now.toISOString(),
      replayed: false,
    }
  }

  /**
   * 승인자가 발행 시점에도 권한을 가지고 있는지 DB의 현재 역할로 확인한다. 자동 발행 정책의 승인은 후보를 만든 모든
   * 출처가 사용 중이고 자동 발행을 계속 허용할 때만 유효하다.
   */
  private async approverAuthorized(
    tx: CatalogTransactionalPorts,
    header: ChangeSetRecord,
    revision: ChangeSetRevisionRecord,
    approval: ApprovalRecord,
  ): Promise<boolean> {
    if (approval.approverSource === 'auto_publish_policy') {
      if (header.scope.kind !== 'public') return false
      const sources = await tx.ingestion.findCandidateSources(revision.candidateIds)
      return sources.length > 0 && sources.every((source) => source.enabled && source.autoPublish)
    }
    if (approval.approverId === null) return false
    if (header.scope.kind === 'public')
      return (await tx.platformRoles.listByUser(approval.approverId)).some(
        (role) => role.role === 'price_publisher',
      )
    const membership = await tx.memberships.findActive(
      header.scope.organizationId,
      approval.approverId,
    )
    return membership?.roles.includes('admin') ?? false
  }
}
