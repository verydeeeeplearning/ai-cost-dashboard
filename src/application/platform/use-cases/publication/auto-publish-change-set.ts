import type { ChangeSetCommand, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import {
  decideAutoPublish,
  type AutoPublishDecision,
  type AutoPublishRefusal,
} from '@/domain/policies/auto-publish-policy'
import { ApproveChangeSet, type ApproveChangeSetDependencies } from './approve-change-set'
import { isAutoPublishPolicy } from './change-set-support'
import {
  PublishCatalogRelease,
  type PreparedPublication,
  type PublicationResultDto,
} from './publish-catalog-release'
import { SubmitChangeSet } from './submit-change-set'
import { ValidateChangeSet, type ValidateChangeSetDependencies } from './validate-change-set'

export interface AutoPublishChangeSetDependencies
  extends ValidateChangeSetDependencies, ApproveChangeSetDependencies {}

/** 검증과 자동 발행 판단을 마친 결과다. 발행할 수 있으면 트랜잭션 밖에서 컴파일한 다음 버전을 포함한다. */
export interface PreparedAutoPublish {
  readonly changeSet: ChangeSetDto
  readonly decision: AutoPublishDecision
  readonly publication: PreparedPublication | null
}

export type AutoPublishResult =
  | {
      readonly status: 'published'
      readonly changeSet: ChangeSetDto
      readonly publication: PublicationResultDto
    }
  | {
      readonly status: 'skipped'
      readonly reason: AutoPublishRefusal
      readonly changeSet: ChangeSetDto
    }

const SYSTEM_COMMENT = '자동 발행 정책(변경 등급 A)으로 승인했다.'

/**
 * 변경 세트를 자동 발행 정책으로 검증·승인·발행한다(2D 단계 5). 검증, 검토 요청, 승인, 발행은 2C의 유스케이스를 그대로
 * 호출하고, 정책이 허용하지 않으면 검증한 초안으로 남겨 가격 게시자의 검토를 기다린다. 검토 요청·시스템 승인·발행은
 * 한 트랜잭션에 저장한다. 준비한 뒤 출처의 자동 발행 허용이 꺼지면, 발행 유스케이스의 승인자 권한 확인이
 * APPROVAL_REVOKED로 거부하고 트랜잭션 전체를 되돌린다.
 */
export class AutoPublishChangeSet {
  constructor(private readonly dependencies: AutoPublishChangeSetDependencies) {}

  async execute(context: RequestContext, command: ChangeSetCommand): Promise<AutoPublishResult> {
    return this.complete(context, await this.prepare(context, command))
  }

  async prepare(context: RequestContext, command: ChangeSetCommand): Promise<PreparedAutoPublish> {
    if (!isAutoPublishPolicy(context)) throw new PlatformError('FORBIDDEN')
    const validator = new ValidateChangeSet(this.dependencies)
    const changeSet = await validator.execute(context, await validator.prepare(context, command))
    const { decision, headReleaseId } = await this.dependencies.unitOfWork.run((tx) =>
      this.decide(tx, changeSet),
    )
    if (!decision.allowed) return { changeSet, decision, publication: null }
    const publication = await new PublishCatalogRelease(this.dependencies).prepare(context, {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
      expectedCurrentReleaseId: headReleaseId,
    })
    return { changeSet, decision, publication }
  }

  complete(context: RequestContext, prepared: PreparedAutoPublish): Promise<AutoPublishResult> {
    const { changeSet } = prepared
    if (!prepared.decision.allowed || prepared.publication === null)
      return Promise.resolve({
        status: 'skipped',
        reason: prepared.decision.allowed ? 'NOT_CLASSIFIED' : prepared.decision.reason,
        changeSet,
      })
    const publication = prepared.publication
    return this.dependencies.unitOfWork.run(async (tx): Promise<AutoPublishResult> => {
      const command = { changeSetId: changeSet.id, expectedRevisionId: changeSet.revision.id }
      const submitted = await new SubmitChangeSet(this.dependencies).execute(context, command, tx)
      const validation = submitted.revision.validation!
      const approved = await new ApproveChangeSet(this.dependencies).execute(
        context,
        {
          ...command,
          contentHash: submitted.revision.contentHash,
          validationHash: validation.validationHash,
          acknowledgedWarnings: validation.issues.map(warningKeyOf),
          comment: SYSTEM_COMMENT,
        },
        tx,
      )
      const published = await new PublishCatalogRelease(this.dependencies).execute(
        context,
        publication,
        tx,
      )
      return { status: 'published', changeSet: approved, publication: published }
    })
  }

  /** 저장한 검증 결과, 변경 출처, 출처 설정으로 자동 발행 여부를 정한다. */
  private async decide(
    tx: CatalogTransactionalPorts,
    changeSet: ChangeSetDto,
  ): Promise<{ readonly decision: AutoPublishDecision; readonly headReleaseId: string | null }> {
    const revision = await tx.changeSets.findRevision(changeSet.revision.id)
    const validation = revision?.validation ?? null
    if (revision === null || validation === null) throw new PlatformError('INTEGRITY_VIOLATION')
    const decision = decideAutoPublish({
      scopeKind: changeSet.scope.kind,
      blockingCount: validation.blockingCount,
      classification: validation.classification ?? null,
      everyChangeFromCandidate: revision.changes.every(
        (change) =>
          (change.action === 'upsert' || change.action === 'upsert_throughput') &&
          change.candidateId !== null &&
          change.reason === null,
      ),
      sources: await tx.ingestion.findCandidateSources(revision.candidateIds),
      warningCodes: validation.issues
        .filter((issue) => issue.severity === 'warning')
        .map((issue) => issue.code),
    })
    return { decision, headReleaseId: validation.headReleaseId }
  }
}
