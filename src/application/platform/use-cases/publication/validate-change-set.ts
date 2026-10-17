import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { ChangeSetCommand, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ChangeSetRecord,
  ChangeSetRevisionRecord,
  ImpactSummary,
  StoredValidation,
} from '@/application/platform/ports/change-sets'
import type {
  ImpactEstimator,
  ReleaseCompiler,
} from '@/application/platform/ports/release-compiler'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { assertExpectedRevision } from '@/domain/platform/publication/change-set'
import {
  priceChangesOf,
  definitionChangesOf,
  throughputChangesOf,
  validateCatalogChanges,
} from '@/domain/platform/publication/catalog-changes'
import type { ValidationIssue } from '@/domain/platform/publication/price-changes'
import {
  changeSetDto,
  organizationIdOf,
  requireChangeSet,
  requireCurrentRevision,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'
import { classifyCandidates } from './classify-candidates'
import {
  buildNextPrices,
  buildNextThroughput,
  readEditBase,
  buildNextModelIdentities,
} from './next-release'

export interface ValidateChangeSetDependencies extends ChangeSetDependencies {
  readonly compiler: ReleaseCompiler
  readonly estimator: ImpactEstimator
}

/** 트랜잭션 밖에서 계산한 검증 결과다. 저장할 때 같은 개정과 같은 현재 릴리스인지 다시 확인한다. */
export interface PreparedValidation {
  readonly changeSetId: string
  readonly revisionId: string
  readonly headReleaseId: string | null
  readonly validation: StoredValidation
  readonly validationHash: string
  readonly impact: ImpactSummary | null
}

function assertDraft(header: ChangeSetRecord): void {
  if (header.status !== 'draft')
    throw new PlatformDomainError(
      'INVALID_CHANGE_SET_TRANSITION',
      '초안 상태의 변경 세트만 검증할 수 있다.',
    )
}

/**
 * 변경 세트를 검증한다(UC07). 도메인 규칙으로 가격 변경을 검사하고, 차단 문제가 없으면 다음 버전의 릴리스를 컴파일해
 * 목록·계산 단가의 일치를 확인하며, 대표 시나리오의 변경 전후 금액을 계산한다. 결과는 같은 내용의 새 불변 개정에
 * 저장하고, 검증 전 개정을 부모로 연결한다. 외부 통신은 하지 않는다.
 */
export class ValidateChangeSet {
  constructor(private readonly dependencies: ValidateChangeSetDependencies) {}

  async prepare(context: RequestContext, command: ChangeSetCommand): Promise<PreparedValidation> {
    const { header, revision, headReleaseId, base, next, throughput, modelIdentity } =
      await this.dependencies.unitOfWork.run(async (tx) => {
        const header = await requireChangeSet(tx, context, command.changeSetId, false)
        assertDraft(header)
        assertExpectedRevision(header.currentRevisionId, command.expectedRevisionId)
        const revision = await requireCurrentRevision(tx, header)
        const base = await readEditBase(tx, header)
        return {
          header,
          revision,
          headReleaseId: await tx.changeSets.currentReleaseId(header.scope),
          modelIdentity: await buildNextModelIdentities(
            tx,
            header,
            definitionChangesOf(revision.changes).filter(
              (change) => change.action === 'upsert_model',
            ),
            this.dependencies,
          ),
          base,
          next: await buildNextPrices(
            tx,
            header,
            base.prices,
            priceChangesOf(revision.changes),
            this.dependencies,
          ),
          throughput: await buildNextThroughput(
            tx,
            header,
            base.throughput,
            throughputChangesOf(revision.changes),
            this.dependencies,
          ),
        }
      })
    const valuationDate = context.now.toISOString().slice(0, 10)
    const result = validateCatalogChanges({
      scope: header.scope,
      base: base.prices,
      throughputBase: base.throughput,
      changes: revision.changes,
      knownModelIds: new Set([
        ...(await this.dependencies.compiler.knownModelIds(header.baseReleaseId)),
        ...modelIdentity.models.map((model) => model.model.id),
      ]),
      valuationDate,
    })
    const issues: ValidationIssue[] = [...result.issues]
    let compile: StoredValidation['compile'] = { status: 'skipped' }
    let impact: ImpactSummary | null = null
    if (!issues.some((issue) => issue.severity === 'blocking')) {
      const compiled = await this.dependencies.compiler.compile({
        baseReleaseId: header.baseReleaseId,
        releaseId: `draft-${revision.id}`,
        scope: header.scope,
        basePublicReleaseId: header.basePublicReleaseId,
        contractPolicy: header.contractPolicy,
        definitionChanges: definitionChangesOf(revision.changes),
        valuationDate,
        prices: next.prices,
        modelIdentity,
        inheritedDefinitionReleaseId: header.inheritedContractReleaseId,
        carriedRevisionIds: [
          ...base.carried
            .filter((item) => !item.logicalKey.startsWith('model:'))
            .map((item) => item.revisionId),
          ...modelIdentity.models.map((model) => model.id),
          ...throughput.revisions.map((item) => item.id),
        ],
      })
      if (compiled.ok) {
        compile = { status: 'passed' }
        impact = await this.dependencies.estimator.estimate({
          baseReleaseId: header.baseReleaseId,
          compiled: compiled.release,
          changedLogicalKeys: result.items
            .filter((item) => item.action !== 'unchanged')
            .map((item) => item.logicalKey),
        })
        if (!impact.complete)
          issues.push({ code: 'IMPACT_INCOMPLETE', severity: 'warning', logicalKey: null })
      } else {
        compile = { status: 'failed', detail: compiled.detail }
        issues.push({
          code: 'COMPILE_FAILED',
          severity: 'blocking',
          logicalKey: null,
          detail: compiled.detail,
        })
      }
    }
    const validation: StoredValidation = {
      ...result,
      issues,
      classification: classifyCandidates({
        throughputItems: result.throughputItems,
        throughputBaseKeys: base.throughput.map((curve) => curve.logicalKey),
        base: base.prices,
        changes: priceChangesOf(revision.changes),
        validation: { ...result, issues },
      }),
      contentHash: revision.contentHash,
      baseReleaseId: header.baseReleaseId,
      headReleaseId,
      valuationDate,
      blockingCount: issues.filter((issue) => issue.severity === 'blocking').length,
      warningCount: issues.filter((issue) => issue.severity === 'warning').length,
      compile,
    }
    return {
      changeSetId: header.id,
      revisionId: revision.id,
      headReleaseId,
      validation,
      validationHash: await contentHash({ validation, impact }, this.dependencies.hasher),
      impact,
    }
  }

  execute(
    context: RequestContext,
    prepared: PreparedValidation,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.save(context, prepared, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.save(context, prepared, tx))
  }

  private async save(
    context: RequestContext,
    prepared: PreparedValidation,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const header = await requireChangeSet(tx, context, prepared.changeSetId, true)
    assertDraft(header)
    assertExpectedRevision(header.currentRevisionId, prepared.revisionId)
    const current = await requireCurrentRevision(tx, header)
    if ((await tx.changeSets.currentReleaseId(header.scope)) !== prepared.headReleaseId)
      throw new PlatformError('VALIDATION_STALE')
    const revision: ChangeSetRevisionRecord = {
      ...current,
      id: this.dependencies.ids.next(),
      revisionNumber: current.revisionNumber + 1,
      expectedParentId: current.id,
      validation: prepared.validation,
      validationHash: prepared.validationHash,
      impactSummary: prepared.impact,
      createdBy: context.actor.kind === 'user' ? context.actor.userId : current.createdBy,
      createdAt: context.now,
    }
    await tx.changeSets.insertRevision(revision)
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'draft',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.validated',
        targetId: header.id,
        details: {
          revisionNumber: revision.revisionNumber,
          blocking: prepared.validation.blockingCount,
          warnings: prepared.validation.warningCount,
        },
      },
      tx.audit,
    )
    return changeSetDto(
      { ...header, currentRevisionId: revision.id, updatedAt: context.now },
      revision,
    )
  }
}
