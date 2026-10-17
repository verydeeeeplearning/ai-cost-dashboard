import 'server-only'
import { z } from 'zod'
import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { SourcePipelineStatusDto } from '@/application/dtos/reference-pipeline'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadReferenceManifest } from '@/application/reference-data/read-reference-manifest'
import { ReviewInitialFxRun } from '@/application/reference-data/review-initial-fx-run'
import type { Hasher } from '@/application/ports/hasher'
import type { RunReferenceDataPipeline } from '@/application/reference-data/run-reference-data-pipeline'
import type { RequestContext } from '@/application/platform/request-context'
import type { PublishedManifestStore } from '@/application/reference-data/pipeline-ports'
import { authorize } from '@/domain/platform/access/authorize'
import {
  pipelineFreshness,
  pipelineRightsAllowed,
  retryDisposition,
} from '@/domain/reference-data/pipeline-policy'
import {
  SOURCE_PIPELINE_REGISTRY,
  SOURCE_RESEARCH_REGISTRY,
  defaultSourcePipelinePolicy,
} from '@/infrastructure/reference-data/source-pipeline-registry'
import { sourcePipelinePolicySchema } from '@/infrastructure/persistence/published-data-manifest-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type MutationContext,
} from '@/infrastructure/http/route'

export interface ReferenceDataApiDependencies extends MutationRouteDependencies<CatalogTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly clock: Clock
  readonly manifests: PublishedManifestStore
  readonly pipeline: RunReferenceDataPipeline
  readonly ids: IdGenerator
  readonly resumeCollection: (
    context: RequestContext,
    runId: string,
    deadline?: Date,
  ) => Promise<unknown>
  readonly publishManifest: () => Promise<{ readonly snapshotId: string }>
  readonly hasher: Hasher
}
function requireEditor(actor: MutationContext<unknown, CatalogTransactionalPorts>['actor']) {
  if (actor.kind !== 'user' || !authorize(actor, 'catalog.edit', { kind: 'public' }).allowed)
    throw new PlatformError('FORBIDDEN')
  return actor.userId
}
function requirePublicPublisher(
  actor: MutationContext<unknown, CatalogTransactionalPorts>['actor'],
) {
  if (actor.kind !== 'user' || !authorize(actor, 'catalog.publish', { kind: 'public' }).allowed)
    throw new PlatformError('FORBIDDEN')
  return actor.userId
}
export function createReferenceDataRoutes(deps: ReferenceDataApiDependencies) {
  const reader = new ReadReferenceManifest(deps.manifests, deps.clock)
  return {
    previewFx: defineRoute(
      {
        method: 'GET',
        route: '/api/reference-data/runs/:runId/review-fx',
        requires: ['database', 'auth'],
        handle: async ({ params, requestId }) => {
          if (!z.uuid().safeParse(params.runId).success) throw new PlatformError('NOT_FOUND')
          const actor = await deps.currentActor.current()
          return {
            status: 200,
            body: await new ReviewInitialFxRun(deps).preview(
              { actor, requestId, now: new Date(deps.clock.now()) },
              String(params.runId),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      deps,
    ),
    reviewFx: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/reference-data/runs/:runId/review-fx',
        schema: z.strictObject({
          expectedDigest: z.string().regex(/^[a-f0-9]{64}$/),
          reason: z.string().trim().min(1).max(500),
        }),
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          if (!z.uuid().safeParse(ctx.params.runId).success) throw new PlatformError('NOT_FOUND')
          const context = { actor: ctx.actor, requestId: ctx.requestId, now: ctx.now }
          await new ReviewInitialFxRun(deps).execute(context, {
            ...ctx.body,
            runId: String(ctx.params.runId),
          })
          return {
            status: 200,
            body: { execution: await deps.pipeline.advance(context, String(ctx.params.runId)) },
          }
        },
      },
      deps,
    ),
    current: defineRoute(
      {
        method: 'GET',
        route: '/api/reference-data/current',
        requires: ['database'],
        handle: async () => {
          const result = await reader.execute()
          const freshness = await deps.unitOfWork.run(async (tx) =>
            Promise.all(
              (await tx.ingestion.listSources({ kind: 'public' })).map(async (source) => {
                const policy =
                  (await tx.pipeline!.policy(source.connectorType)) ??
                  defaultSourcePipelinePolicy(source.connectorType)
                const execution = await tx.pipeline!.latest(source.id)
                return {
                  sourceKey: source.connectorType,
                  lastCheckedAt: source.lastRun?.finishedAt?.toISOString() ?? null,
                  collectionStatus: source.lastRun?.status ?? null,
                  publicationStatus: execution?.status ?? null,
                  reason: execution?.reason ?? policy?.holdReason ?? null,
                  ...pipelineFreshness(
                    {
                      lastCheckedAt: source.lastRun?.finishedAt?.toISOString() ?? null,
                      intervalDays: policy?.intervalDays ?? 7,
                      nextReleaseAt: policy?.nextReleaseAt ?? null,
                    },
                    deps.clock.now(),
                  ),
                }
              }),
            ),
          )
          return {
            status: 200,
            body: { ...result, freshness },
            headers: { 'Cache-Control': 'no-store' },
          }
        },
      },
      deps,
    ),
    snapshot: defineRoute(
      {
        method: 'GET',
        route: '/api/reference-data/snapshots/:snapshotId',
        requires: ['database'],
        handle: async ({ params }) => {
          if (!z.uuid().safeParse(params.snapshotId).success) throw new PlatformError('NOT_FOUND')
          const result = await reader.execute(String(params.snapshotId))
          if (!result.manifest) throw new PlatformError('NOT_FOUND')
          return {
            status: 200,
            body: result,
            headers: {
              'Cache-Control': 'private, no-cache',
              ETag: `"${result.manifest.contentHash}"`,
            },
          }
        },
      },
      deps,
    ),
    management: defineRoute(
      {
        method: 'GET',
        route: '/api/reference-data/management',
        requires: ['database', 'auth'],
        handle: async () => {
          const actor = await deps.currentActor.current()
          requireEditor(actor)
          const rows = await deps.unitOfWork.run(async (tx) => {
            const sources = await tx.ingestion.listSources({ kind: 'public' })
            const keys = new Set([
              ...SOURCE_PIPELINE_REGISTRY.map((policy) => policy.sourceKey),
              ...sources.map((source) => source.connectorType),
            ])
            const entries: SourcePipelineStatusDto[] = []
            for (const sourceKey of keys) {
              const configured = await tx.pipeline!.policy(sourceKey)
              const matching = sources.filter((row) => row.connectorType === sourceKey)
              for (const source of matching.length ? matching : [undefined]) {
                const policy = configured ?? defaultSourcePipelinePolicy(sourceKey)
                const lastCollectedAt = source?.lastRun?.finishedAt?.toISOString() ?? null
                const execution = source ? await tx.pipeline!.latest(source.id) : null
                const research = SOURCE_RESEARCH_REGISTRY.find(
                  (row) => `research:${row.id}` === sourceKey || row.id === policy?.researchGroupId,
                )
                entries.push({
                  sourceId: source?.id ?? null,
                  sourceKey,
                  name: research?.name ?? sourceKey,
                  sourceUrls: research?.urls ?? [],
                  policy,
                  configured: configured !== null,
                  lastCollectedAt,
                  execution,
                  collection: source?.lastRun
                    ? {
                        runId: source.lastRun.id,
                        status: source.lastRun.status,
                        lastErrorCode: source.lastRun.lastErrorCode,
                      }
                    : null,
                  holdReason:
                    policy && !pipelineRightsAllowed(policy, deps.clock.now())
                      ? (policy.holdReason ?? 'RIGHTS_UNCONFIRMED_OR_EXPIRED')
                      : null,
                  freshness: pipelineFreshness(
                    {
                      lastCheckedAt: lastCollectedAt,
                      intervalDays: policy?.intervalDays ?? 7,
                      nextReleaseAt: policy?.nextReleaseAt ?? null,
                    },
                    deps.clock.now(),
                  ),
                })
              }
            }
            return entries
          })
          return {
            status: 200,
            body: {
              items: rows,
              snapshotId: (await deps.manifests.current())?.snapshotId ?? null,
              generation: await deps.manifests.generation(),
            },
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      deps,
    ),
    policy: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/reference-data/policies',
        schema: sourcePipelinePolicySchema,
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          const actorUserId = requirePublicPublisher(ctx.actor)
          if (ctx.body.sourceKey === 'research:F05' && ctx.body.holdReason === null)
            throw new PlatformError(
              'VALIDATION_FAILED',
              'FRED는 별도 이용 조건 검토를 마칠 때까지 보류합니다.',
            )
          if (
            ctx.body.sourceKey === 'artificial-analysis-free' &&
            (ctx.body.rights.publish || ctx.body.rights.redistribute)
          )
            throw new PlatformError('FORBIDDEN')
          await deps.unitOfWork.run(async (tx) => {
            await tx.pipeline!.savePolicy(ctx.body, actorUserId, ctx.now)
          })
          return {
            status: 200,
            body: { sourceKey: ctx.body.sourceKey, reviewedAt: ctx.now.toISOString() },
          }
        },
      },
      deps,
    ),
    retry: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/reference-data/runs/:runId/retry',
        schema: z.strictObject({ reason: z.string().trim().min(1).max(500) }),
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          requireEditor(ctx.actor)
          if (!z.uuid().safeParse(ctx.params.runId).success) throw new PlatformError('NOT_FOUND')
          const runId = String(ctx.params.runId)
          const deadline = new Date(Date.parse(deps.clock.now()) + 240_000)
          const collectionComplete = await deps.unitOfWork.run(async (tx) => {
            const run = await tx.ingestion.findRun(runId)
            if (!run || run.scope.kind !== 'public') throw new PlatformError('NOT_FOUND')
            const source = await tx.ingestion.findSource(run.sourceId)
            const policy = source ? await tx.pipeline!.policy(source.connectorType) : null
            if (!policy || !pipelineRightsAllowed(policy, ctx.now.toISOString()))
              throw new PlatformError('FORBIDDEN', '현재 출처 이용 조건을 먼저 확인해야 합니다.')
            if (run.status !== 'completed' && retryDisposition(run.lastErrorCode, 0) === 'held')
              throw new PlatformError(
                'INGESTION_NOT_RESUMABLE',
                '구조·권리 문제를 해결한 뒤 새 수집을 실행해야 합니다.',
              )
            let state = await tx.pipeline!.find(runId)
            let token: string | undefined
            if (!state || state.status === 'running') {
              token = deps.ids.next()
              if (
                !(await tx.pipeline!.claim(
                  runId,
                  token,
                  ctx.now,
                  new Date(ctx.now.getTime() + 270_000),
                ))
              )
                throw new PlatformError('INGESTION_RUN_IN_PROGRESS')
              state = await tx.pipeline!.find(runId)
            }
            if (!state) throw new PlatformError('NOT_FOUND')
            if (state.status === 'completed') return true
            await tx.pipeline!.save(
              {
                ...state,
                status: 'pending',
                consecutiveFailures: 0,
                reason: state.reason === 'REVIEW_REQUIRED' ? 'REVIEW_REQUIRED' : null,
                updatedAt: ctx.now.toISOString(),
              },
              token,
            )
            await tx.pipeline!.event(
              runId,
              ctx.requestId,
              'manual_retry_requested',
              {
                reason: ctx.body.reason,
                actorUserId: ctx.actor.kind === 'user' ? ctx.actor.userId : null,
              },
              ctx.now,
            )
            return run.status === 'completed'
          })
          const context = { actor: ctx.actor, requestId: ctx.requestId, now: ctx.now }
          if (!collectionComplete) await deps.resumeCollection(context, runId, deadline)
          const result = await deps.pipeline.advance(context, runId, deadline)
          return { status: 200, body: { execution: result } }
        },
      },
      deps,
    ),
    restore: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/reference-data/restore',
        schema: z.strictObject({
          snapshotId: z.uuid(),
          expectedGeneration: z.number().int().positive(),
        }),
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          const actorUserId = requirePublicPublisher(ctx.actor)
          if (
            !(await deps.manifests.select(
              ctx.body.snapshotId,
              ctx.body.expectedGeneration,
              actorUserId,
              ctx.now,
            ))
          )
            throw new PlatformError('REVISION_CONFLICT')
          return {
            status: 200,
            body: {
              snapshotId: ctx.body.snapshotId,
              generation: await deps.manifests.generation(),
            },
          }
        },
      },
      deps,
    ),
    publish: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/reference-data/publish',
        schema: z.strictObject({}),
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (ctx) => {
          requirePublicPublisher(ctx.actor)
          const manifest = await deps.publishManifest()
          return { status: 200, body: { snapshotId: manifest.snapshotId } }
        },
      },
      deps,
    ),
  }
}
