import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ModelPerformanceCompiler,
  PerformanceExclusion,
} from '@/application/platform/ports/model-performance-compiler'
import type { ModelPerformanceHead } from '@/application/platform/ports/model-performance-publications'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { authorize } from '@/domain/platform/access/authorize'
import { requireOrganization } from '../organizations/require-organization'
import { sameScope, organizationIdOf } from '../publication/change-set-support'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { withIdentityTransaction } from '../organizations/with-identity-transaction'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { pipelineRightsAllowed } from '@/domain/reference-data/pipeline-policy'

export interface PerformanceReviewRequest {
  readonly sourceId: string
  readonly runId: string
  readonly expectedHead: ModelPerformanceHead | null
  readonly excluded: readonly PerformanceExclusion[]
  readonly acknowledgedWarnings: readonly string[]
}
interface Dependencies {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly compiler: ModelPerformanceCompiler
}

/** 후보·권한·원문과 성능 전용 포인터를 같은 검토 내용으로 검증한다. */
export class ModelPerformanceReview {
  constructor(private readonly dependencies: Dependencies) {}

  locate(snapshotId: string) {
    return this.dependencies.unitOfWork.run((tx) => tx.modelPerformance.locate(snapshotId))
  }

  async readSnapshot(context: RequestContext, snapshotId: string) {
    return this.dependencies.unitOfWork.run(async (tx) => {
      const found = await tx.modelPerformance.locate(snapshotId)
      if (found === null) return null
      await this.access(tx, context, found.scope, 'read')
      const publication = await tx.modelPerformance.find(found.scope, found.publicationId)
      if (publication === null) throw new PlatformError('INTEGRITY_VIOLATION')
      const head = await tx.modelPerformance.head(found.scope, publication.sourceId)
      return {
        publication,
        current: head?.publicationId === publication.id && publication.withdrawal === null,
      }
    })
  }

  async current(context: RequestContext, scope: ReferenceScope) {
    return this.dependencies.unitOfWork.run(async (tx) => {
      await this.access(tx, context, scope, 'read')
      return tx.modelPerformance.currentHeads(scope)
    })
  }

  private async access(
    tx: CatalogTransactionalPorts,
    context: RequestContext,
    scope: ReferenceScope,
    action: 'edit' | 'publish' | 'read',
  ) {
    if (scope.kind === 'public' && action === 'read') return
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    if (scope.kind === 'organization') {
      await requireOrganization(
        tx,
        context,
        scope.organizationId,
        action === 'read' ? 'project.read' : 'contract.manage',
        action !== 'read',
      )
      return
    }
    const roles = await tx.platformRoles.listByUser(context.actor.userId)
    const actor = { ...context.actor, platformRoles: roles.map((row) => row.role) }
    if (!authorize(actor, action === 'publish' ? 'catalog.publish' : 'catalog.edit', scope).allowed)
      throw new PlatformError('FORBIDDEN')
  }

  async authorizeSource(
    context: RequestContext,
    sourceId: string,
    action: 'edit' | 'publish',
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const source = await tx.ingestion.findSource(sourceId)
      if (source === null || source.kind !== 'model_performance')
        throw new PlatformError('NOT_FOUND')
      await this.access(tx, context, source.scope, action)
    })
  }

  async approveMapping(
    context: RequestContext,
    request: {
      sourceId: string
      candidateId: string
      modelReleaseId: string
      modelRevisionId: string
      expectedAliasId: string | null
      reason: string
    },
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const source = await tx.ingestion.findSource(request.sourceId, true)
      if (source === null || source.kind !== 'model_performance')
        throw new PlatformError('NOT_FOUND')
      await this.access(tx, context, source.scope, 'edit')
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      const candidate = (await tx.ingestion.findCandidates([request.candidateId]))[0]
      if (
        candidate === undefined ||
        candidate.sourceId !== source.id ||
        !sameScope(candidate.scope, source.scope) ||
        !['model', 'model_performance'].includes(candidate.kind) ||
        candidate.state === 'rejected'
      )
        throw new PlatformError('NOT_FOUND')
      if (
        request.reason.trim().length === 0 ||
        request.reason.length > 500 ||
        candidate.issues.some(
          (issue) => issue.severity === 'blocking' && issue.code !== 'MODEL_UNRESOLVED',
        )
      )
        throw new PlatformError('VALIDATION_FAILED')
      const release = await tx.publications.findPublishedRelease(request.modelReleaseId)
      if (
        release === null ||
        (release.scope.kind !== 'public' && !sameScope(release.scope, source.scope)) ||
        (await tx.publications.isWithdrawn(release.releaseId))
      )
        throw new PlatformError('NOT_FOUND')
      const model = (await tx.publications.releaseModelIdentities(release.releaseId)).models.find(
        (row) => row.id === request.modelRevisionId,
      )
      if (
        model === undefined ||
        (model.scope.kind !== 'public' && !sameScope(model.scope, source.scope))
      )
        throw new PlatformError('NOT_FOUND')
      const value = candidate.payload
      if (
        (await contentHash(
          { payload: candidate.payload, issues: candidate.issues },
          this.dependencies.hasher,
        )) !== candidate.contentHash ||
        (await contentHash(model.model, this.dependencies.hasher)) !== model.contentHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        typeof value.providerModelId !== 'string' ||
        typeof value.channel !== 'string' ||
        (value.region !== null && typeof value.region !== 'string')
      )
        throw new PlatformError('VALIDATION_FAILED')
      const readContext =
        source.scope.kind === 'public'
          ? { kind: 'public' as const }
          : {
              kind: 'organization' as const,
              organizationId: source.scope.organizationId,
              actorUserId: context.actor.userId,
            }
      const selected = await tx.ingestion.modelMappings(
        source.id,
        null,
        readContext,
        source.modelMappingAliasIds ?? [],
      )
      const current = selected.find(
        (row) =>
          row.providerModelId === value.providerModelId &&
          row.channel === value.channel &&
          row.region === value.region,
      )
      if ((current?.aliasId ?? null) !== request.expectedAliasId)
        throw new PlatformError('REVISION_CONFLICT')
      const mapping = {
        sourceId: source.id,
        providerModelId: value.providerModelId,
        channel: value.channel,
        region: value.region,
        evidenceIds: [candidate.evidenceId],
      }
      const existing = await tx.publications.findModelAlias(mapping, model.id)
      const alias = existing ?? {
        ...mapping,
        id: this.dependencies.ids.next(),
        scope: source.scope,
        modelRevisionId: model.id,
        contentHash: await contentHash(
          { ...mapping, modelRevisionId: model.id },
          this.dependencies.hasher,
        ),
      }
      if (existing === null)
        await tx.publications.insertModelAlias(alias, context.actor.userId, context.now)
      const next = selected
        .filter((row) => row.aliasId !== current?.aliasId)
        .map((row) => row.aliasId)
      next.push(alias.id)
      await tx.ingestion.setModelMappingAliasIds(source.id, next)
      await recordAuditEvent(
        context,
        {
          organizationId: organizationIdOf(source.scope),
          action: 'model_performance.mapping_approved',
          targetId: alias.id,
          reason: request.reason.trim(),
          details: {
            sourceId: source.id,
            candidateId: candidate.id,
            modelRevisionId: model.id,
            previousAliasId: current?.aliasId ?? '',
          },
        },
        tx.audit,
      )
      return alias
    })
  }

  private async load(
    tx: CatalogTransactionalPorts,
    context: RequestContext,
    request: PerformanceReviewRequest,
    publish = false,
    automatic = false,
  ) {
    const source = await tx.ingestion.findSource(request.sourceId)
    if (source === null || source.kind !== 'model_performance') throw new PlatformError('NOT_FOUND')
    if (automatic) {
      const policy = await tx.pipeline?.policy(source.connectorType)
      if (
        context.actor.kind !== 'system' ||
        context.actor.source !== 'auto_publish_policy' ||
        source.scope.kind !== 'public' ||
        !source.enabled ||
        !source.autoPublish ||
        !policy?.autoPublish ||
        !pipelineRightsAllowed(policy, context.now.toISOString())
      )
        throw new PlatformError('FORBIDDEN')
    } else await this.access(tx, context, source.scope, publish ? 'publish' : 'edit')
    const run = await tx.ingestion.findRun(request.runId, publish)
    if (run === null || run.sourceId !== source.id || !sameScope(run.scope, source.scope))
      throw new PlatformError('NOT_FOUND')
    if (
      run.status !== 'completed' ||
      run.cursor != null ||
      run.finishedAt === null ||
      run.parserVersion !== source.parserVersion ||
      run.lastErrorCode !== null
    )
      throw new PlatformError('VALIDATION_FAILED', '완전 수집한 같은 출처·파서의 실행이 필요하다.')
    const evidence = await tx.ingestion.listEvidence(run.id)
    if (
      evidence.length !== run.pageCount ||
      evidence.some(
        (row, index) =>
          row.pageIndex !== index ||
          row.sourceId !== source.id ||
          row.parserVersion !== run.parserVersion ||
          !sameScope(row.scope, source.scope),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const candidates = (await tx.ingestion.listCandidates(run.id)).filter(
      (row) => row.kind === 'model_performance',
    )
    if (
      candidates.length === 0 ||
      candidates.some(
        (row) =>
          row.sourceId !== source.id ||
          !sameScope(row.scope, source.scope) ||
          row.state === 'rejected' ||
          !evidence.some((item) => item.id === row.evidenceId),
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    const excluded = new Map(request.excluded.map((row) => [row.candidateId, row.reason.trim()]))
    if (
      excluded.size !== request.excluded.length ||
      [...excluded].some(
        ([id, reason]) =>
          !candidates.some((row) => row.id === id) || reason.length === 0 || reason.length > 500,
      )
    )
      throw new PlatformError('VALIDATION_FAILED', '검토할 제외 사유를 확인해야 한다.')
    const readContext =
      source.scope.kind === 'public'
        ? { kind: 'public' as const }
        : {
            kind: 'organization' as const,
            organizationId: source.scope.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : '',
          }
    const mappings = await tx.ingestion.modelMappings(
      source.id,
      run.modelMappingReleaseId ?? null,
      readContext,
      run.modelMappingAliasIds,
    )
    const warnings: string[] = []
    for (const row of candidates) {
      const value = row.payload
      if (
        row.runId !== run.id ||
        value.sourceId !== source.id ||
        value.parserVersion !== run.parserVersion ||
        value.modelMappingReleaseId !== (run.modelMappingReleaseId ?? null) ||
        canonicalJson(value.scope) !== canonicalJson(source.scope) ||
        !evidence.some(
          (item) =>
            item.id === row.evidenceId && item.runId === run.id && item.rawHash === value.rawHash,
        ) ||
        (await contentHash(
          { payload: row.payload, issues: row.issues },
          this.dependencies.hasher,
        )) !== row.contentHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (excluded.has(row.id)) {
        if (
          row.issues.length === 0 ||
          row.issues.some(
            (issue) => !['MODEL_UNRESOLVED', 'MODEL_PERFORMANCE_MISSING'].includes(issue.code),
          )
        )
          throw new PlatformError(
            'VALIDATION_FAILED',
            '미대응·지표 없음 이외의 문제를 임의 제외할 수 없다.',
          )
        continue
      }
      if (row.issues.some((issue) => issue.severity === 'blocking'))
        throw new PlatformError('VALIDATION_FAILED', '보류한 성능 후보를 먼저 검토해야 한다.')
      if (
        !mappings.some(
          (mapping) =>
            mapping.aliasId === value.modelAliasId &&
            mapping.modelRevisionId === value.modelRevisionId &&
            mapping.modelId === value.modelId &&
            mapping.providerModelId === value.providerModelId &&
            mapping.channel === value.channel &&
            mapping.region === value.region,
        )
      )
        throw new PlatformError('VALIDATION_FAILED', '승인한 고정 모델 대응을 확인해야 한다.')
      warnings.push(
        ...row.issues
          .filter((issue) => issue.severity === 'warning')
          .map((issue) => `${row.id}:${issue.code}:${issue.field ?? ''}`),
      )
    }
    const binding = {
      sourceId: source.id,
      scope: source.scope,
      runId: run.id,
      parserVersion: run.parserVersion,
      modelMappingReleaseId: run.modelMappingReleaseId ?? null,
      modelMappingAliasIds: run.modelMappingAliasIds ?? null,
      candidates: candidates
        .map((row) => ({ id: row.id, contentHash: row.contentHash }))
        .sort((a, b) => a.id.localeCompare(b.id, 'en')),
      evidence: evidence.map((row) => ({
        id: row.id,
        rawHash: row.rawHash,
        pageIndex: row.pageIndex,
      })),
      excluded: [...excluded].sort(),
      expectedHead: request.expectedHead,
    }
    return { source, run, candidates, evidence, binding, warnings }
  }

  async validate(
    context: RequestContext,
    request: PerformanceReviewRequest,
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const read = await this.load(tx, context, request)
      const compiled = await this.dependencies.compiler.compile({
        ...read,
        excluded: request.excluded,
      })
      const validationHash = await contentHash(
        { binding: read.binding, contentHash: compiled.contentHash },
        this.dependencies.hasher,
      )
      return {
        validationHash,
        snapshotId: compiled.snapshotId,
        contentHash: compiled.contentHash,
        warnings: read.warnings,
        candidateCount: read.candidates.length,
        scope: read.source.scope,
      }
    })
  }

  async autoPublish(
    context: RequestContext,
    input: { readonly sourceId: string; readonly runId: string },
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const expectedHead = await tx.modelPerformance.head({ kind: 'public' }, input.sourceId, true)
      const request = { ...input, expectedHead, excluded: [], acknowledgedWarnings: [] }
      const read = await this.load(tx, context, request, true, true)
      const previous = expectedHead?.publicationId
        ? await tx.modelPerformance.find({ kind: 'public' }, expectedHead.publicationId)
        : null
      if (!previous || previous.withdrawal)
        throw new PlatformError('VALIDATION_FAILED', 'INITIAL_MEASUREMENT_REVIEW_REQUIRED')
      const old = await tx.ingestion.findCandidates(previous.candidateIds)
      const byKey = new Map(old.map((row) => [row.logicalKey, row]))
      const whole = await tx.ingestion.listCandidates(read.run.id)
      const models = whole.filter((row) => row.kind === 'model')
      const trustedModels = (await tx.pipeline?.reviewedModels(read.source.id, read.run.id)) ?? []
      const modelSignature = (payload: Readonly<Record<string, unknown>>) =>
        canonicalJson(
          Object.fromEntries(
            Object.entries(payload).filter(([key]) => key !== 'modelMappingReleaseId'),
          ),
        )
      if (
        whole.length !== read.run.recordCount ||
        whole.some((row) => !['model', 'model_performance'].includes(row.kind)) ||
        new Set(models.map((row) => row.logicalKey)).size !== models.length
      )
        throw new PlatformError('VALIDATION_FAILED', 'MEASUREMENT_VALIDATION_FAILED')
      for (const row of models) {
        if (
          row.issues.length ||
          (await contentHash(
            { payload: row.payload, issues: row.issues },
            this.dependencies.hasher,
          )) !== row.contentHash ||
          !read.candidates.some((performance) =>
            [
              'providerModelId',
              'channel',
              'region',
              'modelId',
              'modelRevisionId',
              'modelAliasId',
            ].every((key) => performance.payload[key] === row.payload[key]),
          )
        )
          throw new PlatformError('VALIDATION_FAILED', 'MEASUREMENT_VALIDATION_FAILED')
        if (
          !trustedModels.some(
            (old) =>
              old.logicalKey === row.logicalKey &&
              modelSignature(old.payload) === modelSignature(row.payload),
          )
        )
          throw new PlatformError('VALIDATION_FAILED', 'NEW_MODEL_OR_MAPPING_REVIEW_REQUIRED')
      }
      if (
        read.warnings.length ||
        old.some((row) => !read.candidates.some((next) => next.logicalKey === row.logicalKey))
      )
        throw new PlatformError('VALIDATION_FAILED', 'MEASUREMENT_CORRECTION_REVIEW_REQUIRED')
      let changed = 0
      const stable = (payload: Readonly<Record<string, unknown>>) =>
        Object.fromEntries(
          Object.entries(payload).filter(
            ([key]) => !['scores', 'rawHash', 'sourceRows', 'modelMappingReleaseId'].includes(key),
          ),
        )
      for (const row of read.candidates) {
        const before = byKey.get(row.logicalKey)
        if (!before || canonicalJson(stable(before.payload)) !== canonicalJson(stable(row.payload)))
          throw new PlatformError('VALIDATION_FAILED', 'NEW_MODEL_OR_MAPPING_REVIEW_REQUIRED')
        const scores = row.payload.scores as readonly Record<string, unknown>[]
        const prior = before.payload.scores as readonly Record<string, unknown>[]
        if (
          prior.some(
            (score) => !scores.some((next) => canonicalJson(next) === canonicalJson(score)),
          )
        )
          throw new PlatformError('VALIDATION_FAILED', 'MEASUREMENT_CORRECTION_REVIEW_REQUIRED')
        if (scores.length > prior.length) changed++
      }
      if (!changed) return previous
      if (changed * 5 > read.candidates.length)
        throw new PlatformError('VALIDATION_FAILED', 'BULK_CHANGE')
      const compiled = await this.dependencies.compiler.compile({ ...read, excluded: [] })
      const validationHash = await contentHash(
        { binding: read.binding, contentHash: compiled.contentHash },
        this.dependencies.hasher,
      )
      return this.publishInternal(context, { ...request, validationHash, reviewed: true }, tx, true)
    })
  }

  publish(
    context: RequestContext,
    request: PerformanceReviewRequest & {
      readonly validationHash: string
      readonly reviewed: boolean
    },
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return this.publishInternal(context, request, transaction)
  }

  private async publishInternal(
    context: RequestContext,
    request: PerformanceReviewRequest & {
      readonly validationHash: string
      readonly reviewed: boolean
    },
    transaction?: CatalogTransactionalPorts | null,
    automatic = false,
  ) {
    if (!request.reviewed)
      throw new PlatformError('VALIDATION_FAILED', '검증한 성능 자료의 명시적인 검토가 필요하다.')
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const read = await this.load(tx, context, request, true, automatic)
      let compiled
      try {
        compiled = await this.dependencies.compiler.compile({ ...read, excluded: request.excluded })
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'VALIDATION_FAILED') throw error
        throw new PlatformError('VALIDATION_STALE', '성능 후보를 다시 검증해야 한다.')
      }
      const validationHash = await contentHash(
        { binding: read.binding, contentHash: compiled.contentHash },
        this.dependencies.hasher,
      )
      if (validationHash !== request.validationHash) throw new PlatformError('VALIDATION_STALE')
      if (read.warnings.some((key) => !request.acknowledgedWarnings.includes(key)))
        throw new PlatformError('WARNING_ACKNOWLEDGEMENT_REQUIRED')
      const current = await tx.modelPerformance.head(read.source.scope, read.source.id, true)
      if (
        current?.publicationId !== request.expectedHead?.publicationId ||
        current?.generation !== request.expectedHead?.generation
      )
        throw new PlatformError('REVISION_CONFLICT', '성능 현재 자료가 변경되었다.')
      const existing = await tx.modelPerformance.findSnapshot(
        read.source.scope,
        read.source.id,
        compiled.snapshotId,
      )
      if (existing !== null) {
        if (existing.withdrawal !== null)
          throw new PlatformError('VALIDATION_FAILED', '철회한 성능 자료를 다시 발행할 수 없다.')
        return existing
      }
      if (!automatic && context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      const actorUserId = context.actor.kind === 'user' ? context.actor.userId : null
      const publication = {
        id: this.dependencies.ids.next(),
        snapshotId: compiled.snapshotId,
        scope: read.source.scope,
        sourceId: read.source.id,
        revisionId:
          (await tx.modelPerformance.findRevision(
            read.source.scope,
            read.source.id,
            compiled.contentHash,
          )) ?? this.dependencies.ids.next(),
        runId: read.run.id,
        candidateIds: read.candidates.map((row) => row.id),
        review: {
          ...(automatic ? { actorSource: 'auto_publish_policy' } : {}),
          binding: read.binding,
          sourceMetadata: compiled.sourceMetadata,
          excluded: request.excluded,
          acknowledgedWarnings: request.acknowledgedWarnings,
        },
        validationHash,
        reviewedBy: actorUserId,
        publishedBy: actorUserId,
        publishedAt: context.now,
        payload: compiled.payload,
        contentHash: compiled.contentHash,
        evidenceIds: read.evidence.map((row) => row.id),
      }
      await tx.modelPerformance.insert(publication)
      await tx.modelPerformance.moveHead(
        read.source.scope,
        read.source.id,
        publication.id,
        current,
        actorUserId,
        context.now,
      )
      await tx.publications.includeCandidates(publication.candidateIds)
      if (read.source.scope.kind === 'public') {
        const models = (await tx.ingestion.listCandidates(read.run.id)).filter(
          (row) =>
            row.kind === 'model' &&
            row.issues.length === 0 &&
            read.candidates.some((performance) =>
              [
                'providerModelId',
                'channel',
                'region',
                'modelId',
                'modelRevisionId',
                'modelAliasId',
              ].every((key) => performance.payload[key] === row.payload[key]),
            ),
        )
        for (const model of models)
          if (
            (await contentHash(
              { payload: model.payload, issues: model.issues },
              this.dependencies.hasher,
            )) !== model.contentHash
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
        await tx.publications.includeCandidates(models.map((row) => row.id))
        if (models.length)
          await tx.pipeline?.event(
            read.run.id,
            context.requestId,
            'performance_model_observations_verified',
            { candidateIds: models.map((row) => row.id) },
            context.now,
          )
      }
      await recordAuditEvent(
        context,
        {
          organizationId: organizationIdOf(read.source.scope),
          action: 'model_performance.published',
          targetId: publication.id,
          details: {
            sourceId: read.source.id,
            runId: read.run.id,
            snapshotId: compiled.snapshotId,
            candidates: publication.candidateIds.length,
          },
        },
        tx.audit,
      )
      return { ...publication, withdrawal: null }
    })
  }

  async read(
    context: RequestContext,
    request: { readonly scope: ReferenceScope; readonly publicationId: string },
  ) {
    return this.dependencies.unitOfWork.run(async (tx) => {
      await this.access(tx, context, request.scope, 'read')
      const publication = await tx.modelPerformance.find(request.scope, request.publicationId)
      if (publication === null) throw new PlatformError('NOT_FOUND')
      return publication
    })
  }

  async withdraw(
    context: RequestContext,
    request: {
      readonly sourceId: string
      readonly publicationId: string
      readonly expectedHead: ModelPerformanceHead | null
      readonly replacementPublicationId: string | null
      readonly reason: string
    },
    transaction?: CatalogTransactionalPorts | null,
  ) {
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const source = await tx.ingestion.findSource(request.sourceId)
      if (source === null || source.kind !== 'model_performance')
        throw new PlatformError('NOT_FOUND')
      await this.access(tx, context, source.scope, 'publish')
      const current = await tx.modelPerformance.head(source.scope, source.id, true)
      const publication = await tx.modelPerformance.find(source.scope, request.publicationId)
      if (publication === null || publication.sourceId !== source.id)
        throw new PlatformError('NOT_FOUND')
      if (publication.withdrawal !== null) return publication
      if (request.reason.trim().length === 0 || request.reason.length > 500)
        throw new PlatformError('VALIDATION_FAILED')
      if (
        current?.publicationId !== request.expectedHead?.publicationId ||
        current?.generation !== request.expectedHead?.generation
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (request.replacementPublicationId !== null) {
        const replacement = await tx.modelPerformance.find(
          source.scope,
          request.replacementPublicationId,
        )
        if (
          replacement === null ||
          replacement.sourceId !== source.id ||
          replacement.withdrawal !== null ||
          replacement.id === publication.id
        )
          throw new PlatformError('VALIDATION_FAILED')
      }
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      await tx.modelPerformance.withdraw(
        source.scope,
        publication.id,
        source.id,
        request.reason.trim(),
        context.actor.userId,
        context.now,
      )
      const moved = current?.publicationId === publication.id
      if (moved)
        await tx.modelPerformance.moveHead(
          source.scope,
          source.id,
          request.replacementPublicationId,
          current,
          context.actor.userId,
          context.now,
        )
      await recordAuditEvent(
        context,
        {
          organizationId: organizationIdOf(source.scope),
          action: 'model_performance.withdrawn',
          targetId: publication.id,
          reason: request.reason.trim(),
          details: {
            sourceId: source.id,
            replacementPublicationId: request.replacementPublicationId ?? '',
            movedHead: moved,
          },
        },
        tx.audit,
      )
      return (await tx.modelPerformance.find(source.scope, publication.id))!
    })
  }
}
