import type { Hasher } from '@/application/ports/hasher'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { PriceCandidatePayload } from '@/application/platform/catalog/normalize-price-record'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ApprovalRecord,
  ChangeSetRecord,
  ChangeSetRevisionRecord,
} from '@/application/platform/ports/change-sets'
import type { PublisherRef } from '@/application/platform/ports/catalog-publication-writer'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { FieldIssue } from '@/application/errors'
import { authorize } from '@/domain/platform/access/authorize'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { ThroughputCandidatePayload } from '@/application/platform/catalog/normalize-benchmark-rows'
import type { CatalogChange } from '@/domain/platform/publication/catalog-changes'
import type { PriceChangeValue } from '@/domain/platform/publication/price-changes'

const MAX_REASON_LENGTH = 500

export const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()
export const sameScope = (left: ReferenceScope, right: ReferenceScope) =>
  scopeKeyOf(left) === scopeKeyOf(right)
export const organizationIdOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? null : scope.organizationId

/** 로그인한 사용자 ID다. 변경 세트는 사용자만 만들고 바꾼다. */
export function userIdOf(context: RequestContext): string {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  return context.actor.userId
}

/** 등급 A 변경을 자동 발행하는 시스템 정책의 요청인지다(2D 단계 5). */
export function isAutoPublishPolicy(context: RequestContext): boolean {
  return context.actor.kind === 'system' && context.actor.source === 'auto_publish_policy'
}

/** 승인·발행을 기록할 주체다. 사용자 또는 자동 발행 정책만 승인·발행할 수 있다. */
export function publisherOf(context: RequestContext): PublisherRef {
  if (context.actor.kind === 'user') return { kind: 'user', userId: context.actor.userId }
  if (isAutoPublishPolicy(context)) return { kind: 'system', source: 'auto_publish_policy' }
  throw new PlatformError('UNAUTHENTICATED')
}

/**
 * 가격 편집 권한을 확인한다. 공개 범위는 catalog.edit, 조직 범위는 contract.manage가 필요하다. 조직 구성원이 아니면
 * 존재를 알리지 않으므로 404다. hideFromUnauthorized이면 공개 초안처럼 권한 없는 사용자에게 존재를 숨긴다.
 */
export function requireCatalogEditor(
  context: RequestContext,
  scope: ReferenceScope,
  hideFromUnauthorized = false,
): void {
  const result = authorize(
    context.actor,
    scope.kind === 'public' ? 'catalog.edit' : 'contract.manage',
    scope,
  )
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member' || hideFromUnauthorized) throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}

/**
 * 변경 세트를 읽고 편집 권한을 확인한다. 공개 초안은 가격 편집 권한이 없으면 404다. 자동 발행 정책은 공개 범위의
 * 변경 세트만 다룰 수 있고, 조직 범위는 등급과 관계없이 403이다.
 */
export async function requireChangeSet(
  tx: CatalogTransactionalPorts,
  context: RequestContext,
  changeSetId: string,
  forUpdate: boolean,
): Promise<ChangeSetRecord> {
  if (!isAutoPublishPolicy(context)) userIdOf(context)
  const header = await tx.changeSets.findChangeSet(changeSetId, { forUpdate })
  if (header === null) throw new PlatformError('NOT_FOUND')
  if (isAutoPublishPolicy(context)) {
    if (header.scope.kind !== 'public') throw new PlatformError('FORBIDDEN')
    return header
  }
  requireCatalogEditor(context, header.scope, header.scope.kind === 'public')
  return header
}

export async function requireCurrentRevision(
  tx: CatalogTransactionalPorts,
  header: ChangeSetRecord,
): Promise<ChangeSetRevisionRecord> {
  const revision =
    header.currentRevisionId === null
      ? null
      : await tx.changeSets.findRevision(header.currentRevisionId)
  if (revision === null) throw new PlatformError('INTEGRITY_VIOLATION')
  return revision
}

function invalid(issues: readonly FieldIssue[]): PlatformError {
  return new PlatformError('VALIDATION_FAILED', '변경 내용을 확인한다.', { fieldErrors: issues })
}
function reasonOf(reason: string | undefined, path: string): string {
  const trimmed = reason?.trim() ?? ''
  if (trimmed.length === 0 || trimmed.length > MAX_REASON_LENGTH)
    throw invalid([
      { path, code: 'REASON_REQUIRED', message: `1~${MAX_REASON_LENGTH}자의 사유를 입력한다.` },
    ])
  return trimmed
}

export function candidateValue(
  payload: PriceCandidatePayload,
  evidenceId: string,
): PriceChangeValue {
  return {
    modelId: payload.modelId === '' ? null : payload.modelId,
    optionId: payload.optionId,
    provider: payload.provider,
    channel: payload.channel,
    region: payload.region,
    dimension: payload.dimension as PriceChangeValue['dimension'],
    unitQuantity: payload.unitQuantity,
    rate: payload.rate,
    currency: payload.currency,
    conditions: payload.conditions,
    effectiveFrom: payload.effectiveFrom,
    effectiveUntil: payload.effectiveUntil,
    effectiveDateStatus: payload.effectiveDateStatus,
    evidenceIds: [evidenceId],
    conversionFxRevisionId: null,
    ...(payload.market === undefined ? {} : { market: payload.market }),
  }
}

/**
 * 변경 입력을 정규 변경 목록으로 바꾼다. 후보는 같은 범위의 대기 중인 가격 후보여야 하고, 발행을 막는 문제가 있는
 * 후보는 수동 보정값과 사유가 있어야 사용할 수 있다. 수동 보정도 후보의 원문 근거를 유지한다.
 */
export async function normalizeChangeInputs(
  tx: CatalogTransactionalPorts,
  scope: ReferenceScope,
  inputs: readonly ChangeInput[],
): Promise<{
  readonly changes: readonly CatalogChange[]
  readonly candidateIds: readonly string[]
}> {
  const selectedCandidateIds = inputs.flatMap((input) =>
    input.kind === 'candidate' || input.kind === 'upsert_model' ? [input.candidateId] : [],
  )
  if (new Set(selectedCandidateIds).size !== selectedCandidateIds.length)
    throw invalid([
      { path: 'changes', code: 'DUPLICATE_CANDIDATE', message: '같은 후보를 두 번 선택했다.' },
    ])
  const candidateIds = [
    ...new Set(
      inputs.flatMap((input) =>
        input.kind === 'remove'
          ? []
          : [
              input.candidateId,
              ...(input.kind === 'upsert_model'
                ? (input.providerMappings ?? []).map((mapping) => mapping.candidateId)
                : []),
            ],
      ),
    ),
  ]
  const found = new Map(
    (await tx.ingestion.findCandidates(candidateIds)).map((candidate) => [candidate.id, candidate]),
  )
  const changes = inputs.map((input, index): CatalogChange => {
    const path = `changes.${index}`
    if (input.kind === 'remove')
      return {
        action: 'remove',
        logicalKey: input.logicalKey,
        reason: reasonOf(input.reason, `${path}.reason`),
      }
    const candidate = found.get(input.candidateId)
    if (candidate === undefined || !sameScope(candidate.scope, scope))
      throw new PlatformError('NOT_FOUND')
    if (input.kind === 'upsert_model' || input.kind === 'upsert_api_option') {
      const allowedKind =
        input.kind === 'upsert_model'
          ? candidate.kind === 'model'
          : candidate.kind === 'price' || candidate.kind === 'model'
      if (!allowedKind || candidate.state !== 'pending')
        throw invalid([
          {
            path,
            code: 'CANDIDATE_NOT_PENDING',
            message: '대기 중인 모델·가격 후보의 원문 근거가 필요하다.',
          },
        ])
      const reason = input.reason === undefined ? null : reasonOf(input.reason, `${path}.reason`)
      if (candidate.issues.some(({ severity }) => severity === 'blocking') && reason === null)
        throw invalid([
          { path, code: 'REASON_REQUIRED', message: '보류한 원문을 검토한 사유를 입력한다.' },
        ])
      const shared = { candidateId: candidate.id, evidenceIds: [candidate.evidenceId], reason }
      const providerMappings =
        input.kind === 'upsert_model' && input.providerMappings !== undefined
          ? input.providerMappings.map((mapping, mappingIndex) => {
              const original = found.get(mapping.candidateId)
              if (original === undefined || !sameScope(original.scope, scope))
                throw new PlatformError('NOT_FOUND')
              if (
                (original.kind !== 'model' && original.kind !== 'price') ||
                original.state !== 'pending'
              )
                throw invalid([
                  {
                    path: `${path}.providerMappings.${mappingIndex}`,
                    code: 'CANDIDATE_NOT_PENDING',
                    message: '대기 중인 모델·가격 후보의 원문 근거가 필요하다.',
                  },
                ])
              const payload = original.payload
              if (
                (payload.providerModelId ?? payload.modelId) !== mapping.providerModelId ||
                payload.channel !== mapping.channel ||
                (payload.region ?? null) !== mapping.region
              )
                throw invalid([
                  {
                    path: `${path}.providerMappings.${mappingIndex}`,
                    code: 'MODEL_MAPPING_IDENTITY_MISMATCH',
                    message: '원문의 모델 ID·채널·지역이 대응 입력과 다르다.',
                  },
                ])
              return {
                sourceId: original.sourceId,
                providerModelId: mapping.providerModelId,
                channel: mapping.channel,
                region: mapping.region,
                evidenceIds: [original.evidenceId],
              }
            })
          : undefined
      return input.kind === 'upsert_model'
        ? {
            ...shared,
            action: 'upsert_model',
            logicalKey: `model:${input.model.id}`,
            model: input.model,
            ...(providerMappings === undefined ? {} : { providerMappings }),
          }
        : {
            ...shared,
            action: 'upsert_api_option',
            logicalKey: `api_option:${input.option.id}`,
            option: input.option,
          }
    }
    if (
      (candidate.kind !== 'price' && candidate.kind !== 'throughput') ||
      candidate.state !== 'pending'
    )
      throw invalid([
        { path, code: 'CANDIDATE_NOT_PENDING', message: '대기 중인 가격·성능 후보만 선택한다.' },
      ])
    if (candidate.kind === 'throughput') {
      if (input.override !== undefined)
        throw invalid([
          {
            path: `${path}.override`,
            code: 'OVERRIDE_NOT_SUPPORTED',
            message: '성능 곡선 후보는 값을 보정할 수 없다. 원문을 다시 수집한다.',
          },
        ])
      if (candidate.issues.some((issue) => issue.severity === 'blocking'))
        throw invalid([
          { path, code: 'CANDIDATE_BLOCKED', message: '발행을 막는 문제가 있는 성능 곡선 후보다.' },
        ])
      return {
        action: 'upsert_throughput',
        logicalKey: candidate.logicalKey,
        candidateId: candidate.id,
        reason: input.reason === undefined ? null : reasonOf(input.reason, `${path}.reason`),
        curve: {
          ...(candidate.payload as unknown as ThroughputCandidatePayload),
          evidenceIds: [candidate.evidenceId],
        },
      }
    }
    if (input.override === undefined) {
      if (candidate.issues.some((issue) => issue.severity === 'blocking'))
        throw invalid([
          {
            path,
            code: 'CANDIDATE_BLOCKED',
            message: '발행을 막는 문제가 있는 후보는 값을 보정하고 사유를 입력한다.',
          },
        ])
      return {
        action: 'upsert',
        logicalKey: candidate.logicalKey,
        candidateId: candidate.id,
        reason: input.reason === undefined ? null : reasonOf(input.reason, `${path}.reason`),
        price: candidateValue(
          candidate.payload as unknown as PriceCandidatePayload,
          candidate.evidenceId,
        ),
      }
    }
    return {
      action: 'upsert',
      logicalKey: candidate.logicalKey,
      candidateId: candidate.id,
      reason: reasonOf(input.reason, `${path}.reason`),
      price: { ...input.override, evidenceIds: [candidate.evidenceId] },
    }
  })
  return { changes, candidateIds }
}

export function changesHash(changes: readonly CatalogChange[], hasher: Hasher): Promise<string> {
  return contentHash({ changes }, hasher)
}

export function changeSetDto(
  header: ChangeSetRecord,
  revision: ChangeSetRevisionRecord,
  unchanged = false,
  approval: ApprovalRecord | null = null,
): ChangeSetDto {
  const validation = revision.validation
  return {
    approval:
      approval === null || approval.changeSetRevisionId !== revision.id
        ? null
        : {
            id: approval.id,
            approverId: approval.approverId,
            approverSource: approval.approverSource,
            acknowledgedWarnings: approval.acknowledgedWarnings,
            comment: approval.comment,
            approvedAt: approval.createdAt.toISOString(),
          },
    id: header.id,
    scope: header.scope,
    status: header.status,
    baseReleaseId: header.baseReleaseId,
    basePublicReleaseId: header.basePublicReleaseId,
    inheritedContractReleaseId: header.inheritedContractReleaseId,
    contractPolicy: header.contractPolicy,
    note: header.note,
    unchanged,
    revision: {
      id: revision.id,
      revisionNumber: revision.revisionNumber,
      contentHash: revision.contentHash,
      changeCount: revision.changes.length,
      candidateCount: revision.candidateIds.length,
      validation:
        validation === null || revision.validationHash === null
          ? null
          : {
              validationHash: revision.validationHash,
              blockingCount: validation.blockingCount,
              warningCount: validation.warningCount,
              issues: validation.issues,
              items: validation.items,
              throughputItems: validation.throughputItems ?? [],
              impact: revision.impactSummary,
              classification: validation.classification ?? null,
            },
    },
  }
}
