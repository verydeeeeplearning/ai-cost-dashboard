import { CURRENT_DATA_TIMING } from '@/application/current-data-timing'
import { ApplicationError, valueOrThrow } from '@/application/errors'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ServerCatalog, ServerContainer } from '@/infrastructure/config/server-container'
import { defineRoute, type RouteHandler } from '@/infrastructure/http/route'

/**
 * A2는 CDN에만 60초 보관하고, 만료 뒤 5분 동안은 이전 응답을 제공하면서 다시 검증한다. 따라서 새 발행은 최대 60초 뒤
 * 새 견적에 반영된다(2D 6-1). 브라우저는 stale-while-revalidate를 적용하면 발행 직후 첫 조회에 이전 응답을 사용하므로,
 * 브라우저에는 매번 다시 검증하도록 no-cache를 지정하고, 공유 캐시 시간은 CDN 전용 머리글에 둔다. 시간 값은 화면의 감시
 * 주기와 같은 설정에서 읽는다.
 */
const CURRENT_BUNDLE_BROWSER_CACHE = 'public, no-cache'
const CURRENT_BUNDLE_CDN_CACHE = `public, s-maxage=${CURRENT_DATA_TIMING.sharedCacheSeconds}, stale-while-revalidate=${CURRENT_DATA_TIMING.staleWhileRevalidateSeconds}`
/** A4의 현재 모델 목록은 기존과 같이 공유 캐시에 저장하지 않는다. */
const CURRENT_CACHE = 'no-store'
const RELEASE_CACHE = 'public, max-age=3600, s-maxage=86400'

function catalogOf(container: ServerContainer): ServerCatalog {
  if (container.catalog === null) {
    throw new PlatformError('STORAGE_UNAVAILABLE')
  }
  return container.catalog
}

/** 토큰이 포함된 요청의 응답은 공개 CDN에 저장하지 않는다. */
function cacheHeaders(request: Request, value: string): Readonly<Record<string, string>> {
  return { 'Cache-Control': request.headers.has('authorization') ? 'no-store' : value }
}

/** 토큰이 포함된 요청은 캐시에 저장하지 않고, 공개 요청은 브라우저 재검증과 CDN 공유 캐시를 나눠 지정한다. */
function currentBundleHeaders(request: Request): Readonly<Record<string, string>> {
  return request.headers.has('authorization')
    ? { 'Cache-Control': 'no-store' }
    : {
        'Cache-Control': CURRENT_BUNDLE_BROWSER_CACHE,
        'CDN-Cache-Control': CURRENT_BUNDLE_CDN_CACHE,
      }
}

/** A2 GET /api/catalog/current: 기본 릴리스의 요약과 내용 해시다. */
export function createCurrentCatalogRoute(container: ServerContainer): RouteHandler {
  return defineRoute(
    {
      method: 'GET',
      route: '/api/catalog/current',
      requires: ['database'],
      handle: async ({ request }) => ({
        status: 200,
        body: await catalogOf(container).getCurrentCatalog.execute(),
        headers: currentBundleHeaders(request),
      }),
    },
    container.routes,
  )
}

/** A3 GET /api/catalog/releases/:releaseId: 공개 릴리스의 요약이다. */
export function createCatalogReleaseRoute(container: ServerContainer): RouteHandler {
  return defineRoute(
    {
      method: 'GET',
      route: '/api/catalog/releases/:releaseId',
      requires: ['database'],
      handle: async ({ request, params }) => {
        const releaseId = params.releaseId
        if (typeof releaseId !== 'string' || releaseId === '') {
          throw new PlatformError('RELEASE_NOT_FOUND')
        }
        return {
          status: 200,
          body: await catalogOf(container).getCatalogRelease.execute(releaseId),
          headers: cacheHeaders(request, RELEASE_CACHE),
        }
      },
    },
    container.routes,
  )
}

/** A4 GET /api/catalog/models: 기존 2A 모델 목록 DTO를 DB 저장소에서 반환한다. */
export function createCatalogModelsRoute(container: ServerContainer): RouteHandler {
  return defineRoute(
    {
      method: 'GET',
      route: '/api/catalog/models',
      requires: ['database'],
      handle: async ({ request }) => {
        const catalog = catalogOf(container)
        const releaseId =
          new URL(request.url).searchParams.get('releaseId') ??
          (await catalog.referenceData.getDefaultReleaseId())
        const metadata = await catalog.metadata.get(releaseId)
        if (metadata.scope !== 'public') {
          throw new ApplicationError('RELEASE_NOT_FOUND', '공개 모델 목록을 찾을 수 없다.')
        }
        const body = valueOrThrow(await catalog.listModelCatalog.execute({ releaseId }))
        return {
          status: 200,
          body,
          headers: cacheHeaders(
            request,
            new URL(request.url).searchParams.has('releaseId') ? RELEASE_CACHE : CURRENT_CACHE,
          ),
        }
      },
    },
    container.routes,
  )
}
