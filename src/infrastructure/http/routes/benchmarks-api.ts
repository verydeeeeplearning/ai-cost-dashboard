import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PublishedBenchmarkReader } from '@/application/platform/ports/published-benchmarks'
import {
  ReadBenchmarkGroups,
  SelectBenchmarkCurve,
} from '@/application/platform/use-cases/benchmarks/benchmark-queries'
import { readMutationBody } from '@/infrastructure/http/request-body'
import { defineRoute, type RouteDependencies, type RouteHandler } from '@/infrastructure/http/route'

export type BenchmarkRouteId = 'K1' | 'K2' | 'K3' | 'K4' | 'K5'

/** 릴리스 스냅숏의 JSON 원문을 읽는다. 번들 스냅숏 ID와 없는 스냅숏은 null이다. */
export interface BenchmarkSnapshotDocuments {
  document(snapshotId: string): Promise<unknown>
}

/** 릴리스 GPU 가격 목록의 JSON 원문을 읽는다. 번들 목록 ID와 없는 목록은 null이다. */
export interface GpuPriceCatalogDocuments {
  document(catalogId: string): Promise<unknown>
}

const IMMUTABLE = 'public, max-age=31536000, immutable'
const SNAPSHOT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const CATALOG_ID = /^[a-z][a-z0-9-]{0,63}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/)
const DECIMAL = z.string().regex(/^\d{1,12}(\.\d{1,12})?$/)

const listSchema = z.strictObject({
  releaseId: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,199}$/)
    .optional(),
  model: KEY.optional(),
  hardware: KEY.optional(),
  cursor: z.string().min(1).max(1000).optional(),
  limit: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().max(200))
    .optional(),
})
const selectionSchema = z.strictObject({
  releaseId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,199}$/),
  optionId: z.string().min(1).max(200),
  workloadId: z.string().min(1).max(200),
  revisionId: z.string().regex(UUID),
  utilization: DECIMAL,
  targetInteractivity: DECIMAL.optional(),
})

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) throw new PlatformError('VALIDATION_FAILED', '조회 조건을 확인한다.')
  return result.data
}

/**
 * 발행한 공개 성능 곡선의 조회(K1·K2), 선택 변환(K3), 릴리스 스냅숏(K4)이다. 네 경로 모두 익명 요청을 허용하고, 공개
 * 발행 릴리스의 곡선만 다룬다. K3은 DB를 바꾸지 않는 읽기 계산이므로, 멱등 키·감사를 사용하지 않는다. K4는 브라우저가
 * 하드웨어 비교와 계산에 사용하는 스냅숏 JSON이며, 발행 릴리스는 바뀌지 않으므로 장기 캐시한다. K5는 공개 발행
 * 릴리스의 GPU 시간 가격으로 만든 GPU 가격 목록 JSON이며(2D 7-3), K4와 같은 이유로 장기 캐시한다.
 */
export function createBenchmarkRoutes(dependencies: {
  readonly routes: RouteDependencies
  readonly reader: PublishedBenchmarkReader
  readonly snapshots: BenchmarkSnapshotDocuments
  readonly gpuPrices: GpuPriceCatalogDocuments
}): Readonly<Record<BenchmarkRouteId, RouteHandler>> {
  const queries = new ReadBenchmarkGroups(dependencies.reader)
  const select = new SelectBenchmarkCurve(dependencies.reader)
  return {
    K1: defineRoute(
      {
        method: 'GET',
        route: '/api/benchmarks',
        requires: ['database'],
        handle: async ({ request }) => {
          const query = parse(listSchema, Object.fromEntries(new URL(request.url).searchParams))
          const { limit, ...rest } = query
          return {
            status: 200,
            body: await queries.list({ ...rest, limit: limit ?? 100 }),
            // 릴리스를 지정하면 내용이 바뀌지 않으므로 장기 캐시하고, 현재 버전 조회는 캐시하지 않는다.
            headers: { 'Cache-Control': query.releaseId === undefined ? 'no-store' : IMMUTABLE },
          }
        },
      },
      dependencies.routes,
    ),
    K2: defineRoute(
      {
        method: 'GET',
        route: '/api/benchmarks/:revisionId',
        requires: ['database'],
        handle: async ({ params }) => {
          const revisionId = params.revisionId
          if (typeof revisionId !== 'string' || !UUID.test(revisionId))
            throw new PlatformError('NOT_FOUND')
          return {
            status: 200,
            body: await queries.get(revisionId.toLowerCase()),
            headers: { 'Cache-Control': IMMUTABLE },
          }
        },
      },
      dependencies.routes,
    ),
    K3: defineRoute(
      {
        method: 'POST',
        route: '/api/benchmarks/selections',
        requires: ['database'],
        handle: async ({ request }) => ({
          status: 200,
          body: await select.execute(
            parse(selectionSchema, await readMutationBody(request, 16 * 1024)),
          ),
          headers: { 'Cache-Control': 'no-store' },
        }),
      },
      dependencies.routes,
    ),
    K4: defineRoute(
      {
        method: 'GET',
        route: '/api/benchmarks/snapshots/:snapshotId',
        requires: ['database'],
        handle: async ({ params }) => {
          const snapshotId = params.snapshotId
          const document =
            typeof snapshotId === 'string' && SNAPSHOT_ID.test(snapshotId)
              ? await dependencies.snapshots.document(snapshotId)
              : null
          if (document === null) throw new PlatformError('NOT_FOUND')
          return { status: 200, body: document, headers: { 'Cache-Control': IMMUTABLE } }
        },
      },
      dependencies.routes,
    ),
    K5: defineRoute(
      {
        method: 'GET',
        route: '/api/gpu-prices/:catalogId',
        requires: ['database'],
        handle: async ({ params }) => {
          const catalogId = params.catalogId
          const document =
            typeof catalogId === 'string' && CATALOG_ID.test(catalogId)
              ? await dependencies.gpuPrices.document(catalogId)
              : null
          if (document === null) throw new PlatformError('NOT_FOUND')
          return { status: 200, body: document, headers: { 'Cache-Control': IMMUTABLE } }
        },
      },
      dependencies.routes,
    ),
  }
}
