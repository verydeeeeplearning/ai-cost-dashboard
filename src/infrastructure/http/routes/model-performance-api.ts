import 'server-only'
import { ApplicationError } from '@/application/errors'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ModelPerformanceReview } from '@/application/platform/use-cases/model-performance/review-model-performance'
import { defineRoute, type MutationRouteDependencies } from '@/infrastructure/http/route'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { modelPerformanceDocumentOf } from '@/infrastructure/reference-data/published-model-performance-repository'
import {
  loadBundledModelPerformanceDocument,
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { parseModelPerformanceSnapshot } from '@/infrastructure/reference-data/json-model-performance-repository'
import { readBundledModelPerformanceProjection } from '@/infrastructure/reference-data/bundled-model-performance-projection'

interface Dependencies extends MutationRouteDependencies<CatalogTransactionalPorts> {
  readonly review: ModelPerformanceReview
}
const noStore = { 'Cache-Control': 'private, no-store' }
const parseRegisteredSnapshot = async (id: string, document: unknown) => {
  try {
    return await parseModelPerformanceSnapshot(id, document)
  } catch (error) {
    if (
      error instanceof ApplicationError &&
      error.issues.some((issue) => issue.code === 'UNSUPPORTED_SCHEMA_VERSION')
    )
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '지원하는 모델 성능 형식은 1, 2, 3입니다.',
        { details: { supportedVersions: [1, 2, 3] } },
      )
    throw error
  }
}

/** 원문은 불변 캐시하며, 현재·철회 상태와 조직 권한은 캐시하지 않는다. */
export function createModelPerformanceReadRoutes(deps: Dependencies) {
  const snapshot = (status: boolean) =>
    defineRoute(
      {
        method: 'GET',
        route: '/api/model-performance/snapshots/:snapshotId' + (status ? '/status' : ''),
        handle: async (ctx) => {
          const id = ctx.params.snapshotId
          if (
            typeof id !== 'string' ||
            !/^(epoch-\d{4}-\d{2}-\d{2}|mperf-[a-z0-9-]+-[a-f0-9]{64})$/.test(id)
          )
            throw new PlatformError('NOT_FOUND')
          if (new URL(ctx.request.url).searchParams.size !== 0)
            throw new PlatformError('MALFORMED_REQUEST')
          const found = deps.config.database === null ? null : await deps.review.locate(id)
          const actor =
            found?.scope.kind === 'organization'
              ? await deps.currentActor.current()
              : { kind: 'anonymous' as const }
          const value =
            found === null
              ? null
              : await deps.review.readSnapshot(
                  { actor, requestId: ctx.requestId, now: deps.requestNow?.() ?? new Date() },
                  id,
                )
          if (value === null) {
            const document = await loadBundledModelPerformanceDocument(id)
            if (document === null) throw new PlatformError('NOT_FOUND')
            const parsed = await parseRegisteredSnapshot(id, document)
            const projection = status ? await readBundledModelPerformanceProjection(id) : null
            if (parsed.source.scope?.kind === 'organization')
              throw new PlatformError('INTEGRITY_VIOLATION')
            const heads =
              status && deps.config.database !== null
                ? await deps.review.current(
                    { actor: { kind: 'anonymous' }, requestId: ctx.requestId, now: new Date() },
                    { kind: 'public' },
                  )
                : []
            return {
              status: 200,
              body: status
                ? {
                    snapshotId: id,
                    scope: { kind: 'public' },
                    current:
                      id === LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID &&
                      !heads.some((row) => row.connectorType === 'epoch-model-performance'),
                    withdrawal: null,
                    ...(projection ? { referenceProjection: projection.referenceProjection } : {}),
                  }
                : document,
              headers: status
                ? noStore
                : { 'Cache-Control': 'public, max-age=31536000, immutable' },
            }
          }
          const { publication, current } = value
          const document = modelPerformanceDocumentOf(publication)
          await parseRegisteredSnapshot(id, document)
          if (status)
            return {
              status: 200,
              body: {
                snapshotId: id,
                publicationId: publication.id,
                scope: publication.scope,
                sourceId: publication.sourceId,
                current,
                withdrawal: publication.withdrawal,
              },
              headers: noStore,
            }
          return {
            status: 200,
            body: document,
            headers:
              publication.scope.kind === 'public'
                ? { 'Cache-Control': 'public, max-age=31536000, immutable' }
                : noStore,
          }
        },
      },
      deps,
    )
  return {
    snapshot: snapshot(false),
    status: snapshot(true),
    current: defineRoute(
      {
        method: 'GET',
        route: '/api/model-performance/current',
        requires: ['database'],
        handle: async (ctx) => {
          if (new URL(ctx.request.url).searchParams.size !== 0)
            throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: {
              scope: { kind: 'public' },
              heads: await deps.review.current(
                {
                  actor: { kind: 'anonymous' },
                  requestId: ctx.requestId,
                  now: deps.requestNow?.() ?? new Date(),
                },
                { kind: 'public' },
              ),
            },
            headers: noStore,
          }
        },
      },
      deps,
    ),
    organizationCurrent: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/model-performance/current',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const parsed = z.uuid().safeParse(ctx.params.organizationId)
          if (!parsed.success) throw new PlatformError('NOT_FOUND')
          if (new URL(ctx.request.url).searchParams.size !== 0)
            throw new PlatformError('MALFORMED_REQUEST')
          const scope = { kind: 'organization' as const, organizationId: parsed.data.toLowerCase() }
          const actor = await deps.currentActor.current()
          return {
            status: 200,
            body: {
              scope,
              heads: await deps.review.current(
                { actor, requestId: ctx.requestId, now: deps.requestNow?.() ?? new Date() },
                scope,
              ),
            },
            headers: noStore,
          }
        },
      },
      deps,
    ),
  }
}
