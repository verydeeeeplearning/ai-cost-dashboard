import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CatalogSourceRecord,
  CatalogSourceSummary,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import {
  AutoPublishChangeSet,
  type AutoPublishChangeSetDependencies,
} from '@/application/platform/use-cases/publication/auto-publish-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import {
  candidateValue,
  normalizeChangeInputs,
} from '@/application/platform/use-cases/publication/change-set-support'
import { validateCatalogChanges } from '@/domain/platform/publication/catalog-changes'
import { classifyCandidates } from '@/application/platform/use-cases/publication/classify-candidates'
import type { PriceCandidatePayload } from '@/application/platform/catalog/normalize-price-record'
import { validatePriceChanges, type PriceUpsert } from '@/domain/platform/publication/price-changes'
import {
  assessPipelineRun,
  pipelineCollectionDue,
  pipelineRightsAllowed,
  retryDisposition,
} from '@/domain/reference-data/pipeline-policy'
import type { PipelineExecution } from '@/domain/reference-data/published-data-manifest'
import { DEFAULT_CHANGE_DETECTION_POLICY } from '@/domain/policies/change-classification'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { ingestionRunDto } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { assessFxObservations, type FxObservation } from '@/domain/reference-data/fx-observations'
import type { ModelPerformanceReview } from '@/application/platform/use-cases/model-performance/review-model-performance'
import { canonicalJson } from '@/application/mappers/canonical-json'

export interface ReferencePipelineDependencies extends AutoPublishChangeSetDependencies {
  readonly onTransition?: (execution: PipelineExecution, event: string, requestId: string) => void
  readonly performance?: Pick<ModelPerformanceReview, 'autoPublish'>
  readonly clock: Clock
  readonly publishManifest: (
    expectedReleaseId: string | null,
  ) => Promise<{ readonly snapshotId: string }>
}

const publicScope = { kind: 'public' as const }
export class RunReferenceDataPipeline {
  constructor(private readonly deps: ReferencePipelineDependencies) {}
  async allowManualCollection(source: CatalogSourceRecord): Promise<boolean> {
    if (source.scope.kind !== 'public') return true
    return this.deps.unitOfWork.run(async (tx) => {
      const policy = await tx.pipeline?.policy(source.connectorType)
      return policy != null && pipelineRightsAllowed(policy, this.deps.clock.now())
    })
  }
  async allowScheduledCheck(kind: string): Promise<boolean> {
    const keys =
      kind === 'aggregator_cross_check'
        ? ['openrouter-models', 'models-dev-api']
        : kind === 'model_performance_source'
          ? ['epoch-model-performance']
          : []
    if (!keys.length) return false
    return this.deps.unitOfWork.run(async (tx) => {
      const policies = await Promise.all(keys.map((key) => tx.pipeline!.policy(key)))
      return policies.every(
        (policy) => policy !== null && pipelineRightsAllowed(policy, this.deps.clock.now()),
      )
    })
  }
  async shouldCollect(
    source: CatalogSourceRecord & Partial<Pick<CatalogSourceSummary, 'lastRun'>>,
  ): Promise<boolean> {
    if (source.scope.kind !== 'public') return true
    return this.deps.unitOfWork.run(async (tx) => {
      if (!tx.pipeline) return false
      const policy = await tx.pipeline.policy(source.connectorType)
      const latest = await tx.pipeline.latest(source.id)
      if (!latest && source.lastRun && retryDisposition(source.lastRun.lastErrorCode, 0) === 'held')
        return false
      if (
        policy === null ||
        !pipelineRightsAllowed(policy, this.deps.clock.now()) ||
        (latest?.status === 'held' &&
          ![
            'REVIEW_REQUIRED',
            'BULK_CHANGE',
            'AUTO_PUBLISH_NOT_ALLOWED',
            'INITIAL_FX_REVIEW_REQUIRED',
            'INITIAL_RELEASE_REVIEW_REQUIRED',
            'INITIAL_MEASUREMENT_REVIEW_REQUIRED',
            'MEASUREMENT_CORRECTION_REVIEW_REQUIRED',
            'NEW_MODEL_OR_MAPPING_REVIEW_REQUIRED',
            'SPECIALIZED_REVIEW_REQUIRED',
          ].includes(latest.reason ?? ''))
      )
        return false
      if (latest?.status === 'completed' || latest?.status === 'held') {
        const collected = await tx.ingestion.findRun(latest.runId)
        return pipelineCollectionDue(
          {
            lastCheckedAt: collected?.finishedAt?.toISOString() ?? null,
            intervalDays: policy.intervalDays,
            nextReleaseAt: policy.nextReleaseAt,
          },
          this.deps.clock.now(),
        )
      }
      return true
    })
  }
  async pendingRuns() {
    return this.deps.unitOfWork.run(async (tx) => {
      if (!tx.pipeline) return []
      const runs: IngestionRunRecord[] = []
      for (const runId of await tx.pipeline.pending()) {
        const run = await tx.ingestion.findRun(runId)
        if (run && run.scope.kind === 'public') runs.push(run)
      }
      return runs.map(ingestionRunDto)
    })
  }
  async advance(
    context: RequestContext,
    runId: string,
    deadline = new Date(Date.parse(this.deps.clock.now()) + 240_000),
  ): Promise<PipelineExecution | null> {
    const token = this.deps.ids.next()
    const started = new Date(this.deps.clock.now())
    const claimed = await this.deps.unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(runId)
      if (!run || run.scope.kind !== 'public' || !tx.pipeline) return null
      if (!(await tx.pipeline.claim(runId, token, started, new Date(started.getTime() + 270_000))))
        return null
      return { run, state: (await tx.pipeline.find(runId))! }
    })
    if (!claimed) return null
    let state = claimed.state
    const save = async (patch: Partial<PipelineExecution>, code: string) => {
      state = { ...state, ...patch, updatedAt: this.deps.clock.now() }
      await this.deps.unitOfWork.run(async (tx) => {
        await tx.pipeline!.save(state, token)
        await tx.pipeline!.event(
          runId,
          context.requestId,
          code,
          {
            stage: state.stage,
            status: state.status,
            reason: state.reason,
            changeSetId: state.changeSetId,
            releaseId: state.releaseId,
            snapshotId: state.snapshotId,
          },
          new Date(state.updatedAt),
        )
      })
      try {
        this.deps.onTransition?.(state, code, context.requestId)
      } catch {
        // 로그 실패가 확정한 DB 상태를 되돌리지는 않습니다.
      }
    }
    const hold = async (reason: string) => {
      await save({ status: 'held', reason }, 'pipeline_held')
      return state
    }
    const budget = async () => {
      if (Date.parse(this.deps.clock.now()) + 30_000 <= deadline.getTime()) return true
      await save({ status: 'pending', reason: 'PIPELINE_TIME_BUDGET' }, 'pipeline_checkpoint')
      return false
    }
    try {
      if (claimed.run.status !== 'completed') {
        const reason = claimed.run.lastErrorCode
        const attempt = claimed.run.attemptCount ?? 0
        const failures =
          state.consecutiveFailures +
          (reason === null ||
          reason === 'TIME_BUDGET_EXCEEDED' ||
          state.lastCollectionAttempt === attempt
            ? 0
            : 1)
        const retry = retryDisposition(reason, failures)
        await save(
          {
            stage: 'collection',
            status: retry === 'held' ? 'held' : 'retry',
            reason,
            consecutiveFailures: failures,
            lastCollectionAttempt: attempt,
          },
          'collection_incomplete',
        )
        return state
      }
      if (state.stage === 'collection') await save({ stage: 'validation' }, 'collection_completed')
      if (!(await budget())) return state
      const input = await this.deps.unitOfWork.run(async (tx) => {
        const source = await tx.ingestion.findSource(claimed.run.sourceId)
        const policy = source ? await tx.pipeline!.policy(source.connectorType) : null
        return {
          source,
          policy,
          candidates: await tx.ingestion.listCandidates(runId),
          evidence: await tx.ingestion.listEvidence(runId),
          previous: await tx.pipeline!.previousRun(claimed.run.sourceId, runId),
          baseReleaseId: await tx.changeSets.currentReleaseId(publicScope),
        }
      })
      if (
        !input.source?.enabled ||
        !input.policy ||
        !pipelineRightsAllowed(input.policy, this.deps.clock.now())
      )
        return hold('RIGHTS_UNCONFIRMED')
      if (
        claimed.run.cursor != null ||
        claimed.run.lastErrorCode !== null ||
        claimed.run.parserVersion !== input.source.parserVersion ||
        input.evidence.length !== claimed.run.pageCount ||
        input.evidence.some(
          (item, i) =>
            item.pageIndex !== i ||
            !/^[a-f0-9]{64}$/.test(item.rawHash) ||
            item.parserVersion !== claimed.run.parserVersion,
        ) ||
        input.candidates.length !== claimed.run.recordCount
      )
        return hold('COLLECTION_INCOMPLETE')
      const structural = assessPipelineRun({
        complete: true,
        previousCount: input.previous?.recordCount ?? 0,
        currentCount: input.candidates.length,
        automaticCount: 0,
        rightsAllowed: true,
      })
      if (structural.length) return hold(structural.join(','))
      if (state.releaseId === null && state.changeSetId === null && state.stage !== 'manifest') {
        if (!input.source.autoPublish || !input.policy.autoPublish)
          return hold('AUTO_PUBLISH_NOT_ALLOWED')
        if (input.source.kind === 'model_performance') {
          if (!this.deps.performance) return hold('MEASUREMENT_PUBLISHER_UNAVAILABLE')
          try {
            const publication = await this.deps.performance.autoPublish(
              {
                ...context,
                now: new Date(this.deps.clock.now()),
                actor: { kind: 'system', source: 'auto_publish_policy' },
              },
              { sourceId: input.source.id, runId },
            )
            state = { ...state, publishedAt: publication.publishedAt.toISOString() }
          } catch (error) {
            if (error instanceof PlatformError && error.code === 'VALIDATION_FAILED')
              return hold(
                /^[A-Z_]+$/.test(error.message) ? error.message : 'MEASUREMENT_VALIDATION_FAILED',
              )
            throw error
          }
          await save(
            {
              stage: 'manifest',
              verifiedAt: this.deps.clock.now(),
              publishedAt: state.publishedAt,
              reason: null,
              consecutiveFailures: 0,
            },
            'model_performance_verified',
          )
        } else if (input.source.kind === 'fx') {
          if (
            input.candidates.some(
              (candidate) => candidate.kind !== 'fx' || candidate.issues.length > 0,
            )
          )
            return hold('FX_VALIDATION_FAILED')
          const published = await this.deps.unitOfWork.run((tx) =>
            tx.pipeline!.fxObservations(input.source!.id),
          )
          const reason = assessFxObservations(
            input.candidates.map((row) => row.payload as unknown as FxObservation),
            published,
            this.deps.clock.now().slice(0, 10),
          )
          if (reason) return hold(reason)
          await save(
            {
              stage: 'manifest',
              verifiedAt: this.deps.clock.now(),
              publishedAt: this.deps.clock.now(),
              reason: null,
              consecutiveFailures: 0,
            },
            'fx_verified',
          )
        } else if (input.source.kind === 'throughput') {
          if (!input.baseReleaseId) return hold('INITIAL_RELEASE_REVIEW_REQUIRED')
          if (
            input.candidates.some(
              (candidate) => candidate.kind !== 'throughput' || candidate.issues.length > 0,
            )
          )
            return hold('MEASUREMENT_VALIDATION_FAILED')
          const reviewInput = await this.deps.unitOfWork.run(async (tx) => ({
            base: await tx.changeSets.releasePrices(input.baseReleaseId!),
            curves: await tx.changeSets.releaseThroughput(input.baseReleaseId!),
            normalized: await normalizeChangeInputs(
              tx,
              publicScope,
              input.candidates.map((candidate) => ({
                kind: 'candidate',
                candidateId: candidate.id,
              })),
            ),
          }))
          const validation = validateCatalogChanges({
            scope: publicScope,
            base: reviewInput.base,
            throughputBase: reviewInput.curves,
            changes: reviewInput.normalized.changes,
            knownModelIds: new Set(await this.deps.compiler.knownModelIds(input.baseReleaseId)),
            valuationDate: context.now.toISOString().slice(0, 10),
          })
          const classification = classifyCandidates({
            base: [],
            changes: [],
            validation,
            throughputItems: validation.throughputItems,
            policy: { ...DEFAULT_CHANGE_DETECTION_POLICY, autoShareMax: '1' },
          })
          if (
            assessPipelineRun({
              complete: true,
              previousCount: input.previous?.recordCount ?? 0,
              currentCount: input.candidates.length,
              automaticCount: classification.counts.A,
              rightsAllowed: true,
            }).length
          )
            return hold('BULK_CHANGE')
          const allowed = new Set(
            classification.items
              .filter((item) => item.grade === 'A')
              .map((item) => item.logicalKey),
          )
          const selected = input.candidates.filter((candidate) => allowed.has(candidate.logicalKey))
          const review = classification.items.some((item) => !['A', 'record'].includes(item.grade))
          if (selected.length === 0) {
            if (review) return hold('MEASUREMENT_CORRECTION_REVIEW_REQUIRED')
            await save(
              { stage: 'manifest', verifiedAt: this.deps.clock.now(), reason: null },
              'measurement_unchanged',
            )
          } else {
            await this.deps.unitOfWork.run(async (tx) => {
              const system = {
                ...context,
                actor: { kind: 'system' as const, source: 'auto_publish_policy' as const },
              }
              const created = await new CreateChangeSet(this.deps).execute(
                system,
                {
                  scope: publicScope,
                  baseReleaseId: input.baseReleaseId!,
                  changes: selected.map((candidate) => ({
                    kind: 'candidate',
                    candidateId: candidate.id,
                  })),
                },
                tx,
              )
              state = {
                ...state,
                stage: 'publication',
                changeSetId: created.id,
                changeSetRevisionId: created.revision.id,
                reason: review ? 'REVIEW_REQUIRED' : null,
                verifiedAt: this.deps.clock.now(),
                updatedAt: this.deps.clock.now(),
              }
              await tx.pipeline!.save(state, token)
              await tx.pipeline!.event(
                runId,
                context.requestId,
                'measurement_validated',
                { selectedCount: selected.length, reviewRequired: review },
                new Date(state.updatedAt),
              )
            })
          }
        } else {
          if (!input.candidates.every((candidate) => ['price', 'model'].includes(candidate.kind)))
            return hold('SPECIALIZED_REVIEW_REQUIRED')
          if (input.baseReleaseId === null) return hold('INITIAL_RELEASE_REVIEW_REQUIRED')
          const prices = input.candidates.filter((row) => row.kind === 'price')
          const models = input.candidates.filter((row) => row.kind === 'model')
          const knownModelIds = new Set(await this.deps.compiler.knownModelIds(input.baseReleaseId))
          const trusted = await this.deps.unitOfWork.run((tx) =>
            tx.pipeline!.reviewedModels(input.source!.id, runId),
          )
          const modelSignature = (value: Readonly<Record<string, unknown>>) =>
            canonicalJson(
              Object.fromEntries(
                Object.entries(value).filter(([key]) => key !== 'modelMappingReleaseId'),
              ),
            )
          const safeModels = models.filter(
            (row) =>
              row.issues.length === 0 &&
              typeof row.payload.modelId === 'string' &&
              knownModelIds.has(row.payload.modelId) &&
              row.payload.mappingStatus === 'resolved' &&
              (row.state === 'included' ||
                trusted.some(
                  (old) =>
                    old.logicalKey === row.logicalKey &&
                    modelSignature(old.payload) === modelSignature(row.payload),
                )),
          )
          const modelReviews = models.filter((row) => !safeModels.includes(row))
          const blockedModels = new Set(modelReviews.map((row) => row.payload.modelId))
          if (
            new Set(input.candidates.map((row) => `${row.kind}:${row.logicalKey}`)).size !==
            input.candidates.length
          )
            return hold('CONFLICTING_CANDIDATES')
          const base = await this.deps.unitOfWork.run((tx) =>
            tx.changeSets.releasePrices(input.baseReleaseId!),
          )
          const clean = prices.filter(
            (candidate) =>
              candidate.state === 'pending' &&
              !candidate.issues.some((issue) => issue.severity === 'blocking'),
          )
          const changes: PriceUpsert[] = clean.map((candidate) => ({
            action: 'upsert',
            logicalKey: candidate.logicalKey,
            candidateId: candidate.id,
            reason: null,
            price: candidateValue(
              candidate.payload as unknown as PriceCandidatePayload,
              candidate.evidenceId,
            ),
          }))
          const validation = validatePriceChanges({
            scope: publicScope,
            base,
            changes,
            knownModelIds,
            valuationDate: context.now.toISOString().slice(0, 10),
          })
          const classified = classifyCandidates({
            base,
            changes,
            validation,
            policy: { ...DEFAULT_CHANGE_DETECTION_POLICY, autoShareMax: '1' },
          })
          const wholeRun =
            prices.length === 0
              ? []
              : assessPipelineRun({
                  complete: true,
                  previousCount: input.previous?.priceCount ?? 0,
                  currentCount: prices.length,
                  automaticCount: classified.counts.A,
                  rightsAllowed: true,
                })
          if (wholeRun.length) return hold(wholeRun.join(','))
          if (safeModels.length)
            await this.deps.unitOfWork.run(async (tx) => {
              await tx.publications.includeCandidates(safeModels.map((row) => row.id))
              await tx.pipeline!.event(
                runId,
                context.requestId,
                'unchanged_models_verified',
                { candidateIds: safeModels.map((row) => row.id) },
                new Date(this.deps.clock.now()),
              )
            })
          const autoKeys = new Set(
            classified.items
              .filter(
                (item) =>
                  item.grade === 'A' &&
                  !validation.issues.some(
                    (issue) => issue.logicalKey === null || issue.logicalKey === item.logicalKey,
                  ),
              )
              .map((item) => item.logicalKey),
          )
          const selected = clean.filter(
            (candidate) =>
              autoKeys.has(candidate.logicalKey) && !blockedModels.has(candidate.payload.modelId),
          )
          const review =
            modelReviews.length > 0 ||
            clean.length !== prices.length ||
            classified.items.some((item) => !['A', 'record'].includes(item.grade)) ||
            (input.previous?.logicalKeys.some(
              (key) => !input.candidates.some((item) => item.logicalKey === key),
            ) ??
              false)
          if (selected.length === 0) {
            if (review) return hold('REVIEW_REQUIRED')
            await save(
              { stage: 'manifest', verifiedAt: this.deps.clock.now(), reason: null },
              'unchanged_verified',
            )
          } else {
            const system = {
              ...context,
              actor: { kind: 'system' as const, source: 'auto_publish_policy' as const },
            }
            await this.deps.unitOfWork.run(async (tx) => {
              const created = await new CreateChangeSet(this.deps).execute(
                system,
                {
                  scope: publicScope,
                  baseReleaseId: input.baseReleaseId!,
                  changes: selected.map((candidate) => ({
                    kind: 'candidate',
                    candidateId: candidate.id,
                  })),
                },
                tx,
              )
              state = {
                ...state,
                stage: 'publication',
                changeSetId: created.id,
                changeSetRevisionId: created.revision.id,
                reason: review ? 'REVIEW_REQUIRED' : null,
                verifiedAt: this.deps.clock.now(),
                updatedAt: this.deps.clock.now(),
              }
              await tx.pipeline!.save(state, token)
              await tx.pipeline!.event(
                runId,
                context.requestId,
                'run_validated',
                {
                  candidateCount: input.candidates.length,
                  automaticCount: selected.length,
                  reviewRequired: review,
                },
                new Date(state.updatedAt),
              )
            })
          }
        }
      }
      if (state.changeSetId !== null && state.releaseId === null) {
        if (!(await budget())) return state
        const header = await this.deps.unitOfWork.run((tx) =>
          tx.changeSets.findChangeSet(state.changeSetId!, { forUpdate: false }),
        )
        if (!header?.currentRevisionId) return hold('CHANGE_SET_MISSING')
        const existing = await this.deps.unitOfWork.run((tx) =>
          tx.publications.findReleaseByRevision(header.currentRevisionId!),
        )
        if (!existing && header.baseReleaseId !== input.baseReleaseId) {
          const failures = state.consecutiveFailures + 1
          await save(
            {
              stage: 'validation',
              status: failures >= 3 ? 'held' : 'pending',
              reason: 'PUBLICATION_CONFLICT',
              changeSetId: null,
              changeSetRevisionId: null,
              consecutiveFailures: failures,
            },
            'publication_rebase_required',
          )
          return state
        }
        if (existing)
          await save(
            {
              stage: 'manifest',
              releaseId: existing.releaseId,
              publishedAt: existing.publishedAt.toISOString(),
              consecutiveFailures: 0,
            },
            'publication_recovered',
          )
        else {
          const system = {
            ...context,
            actor: { kind: 'system' as const, source: 'auto_publish_policy' as const },
          }
          const publisher = new AutoPublishChangeSet(this.deps)
          const prepared = await publisher.prepare(system, {
            changeSetId: header.id,
            expectedRevisionId: header.currentRevisionId,
          })
          await save(
            { changeSetRevisionId: prepared.changeSet.revision.id },
            'publication_prepared',
          )
          const published = await publisher.complete(system, prepared)
          if (published.status === 'skipped') return hold(published.reason)
          await save(
            {
              stage: 'manifest',
              releaseId: published.publication.releaseId,
              publishedAt: published.publication.publishedAt,
              consecutiveFailures: 0,
            },
            'catalog_published',
          )
        }
      }
      if (!(await budget())) return state
      const manifest = await this.deps.publishManifest(state.releaseId)
      await save(
        {
          stage: 'complete',
          status: state.reason === 'REVIEW_REQUIRED' ? 'held' : 'completed',
          snapshotId: manifest.snapshotId,
          consecutiveFailures: 0,
        },
        'manifest_ready',
      )
      return state
    } catch (error) {
      const code =
        error instanceof PlatformError || error instanceof PlatformDomainError
          ? error.code
          : 'PIPELINE_STORAGE_ERROR'
      const failures = state.consecutiveFailures + 1
      const conflict = [
        'REVISION_CONFLICT',
        'VALIDATION_STALE',
        'RELEASE_HEAD_CHANGED',
        'BASE_RELEASE_CHANGED',
      ].includes(code)
      const reason =
        conflict || (error instanceof PlatformError && error.message === 'PUBLICATION_CONFLICT')
          ? 'PUBLICATION_CONFLICT'
          : code
      await save(
        {
          status: retryDisposition(reason, failures) === 'held' ? 'held' : 'retry',
          reason,
          consecutiveFailures: failures,
        },
        'pipeline_failed',
      )
      return state
    }
  }
}
