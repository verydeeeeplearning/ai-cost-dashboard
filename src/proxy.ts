import { clerkMiddleware } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { authorizedParties } from '@/infrastructure/auth/authorized-parties'
import {
  createUnexpectedErrorReporter,
  diagnoseClerkKeys,
} from '@/infrastructure/auth/clerk-key-diagnostics'

const clerkProxy =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
    ? clerkMiddleware({ authorizedParties: authorizedParties(process.env) })
    : null

/** Clerk 세션 확인의 예상하지 못한 오류를 키 값 없이 서버 로그에 기록한다. */
const reportUnexpectedError = createUnexpectedErrorReporter(
  () =>
    diagnoseClerkKeys(
      {
        CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      },
      (url, init) => fetch(url, init),
    ),
  (label, detail) => console.error(label, detail),
)

/** 공개 경로는 Proxy에 들어오지 않고, 인증 미설정 시 보호 경로도 통과시켜 API가 503을 반환한다. */
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (clerkProxy === null) return NextResponse.next()
  const response = await clerkProxy(request, event)
  if (response instanceof Response)
    reportUnexpectedError(response, (promise) => event.waitUntil(promise))
  return response
}

/**
 * 공개 기준정보 조회(/api/catalog의 current·models·releases)와 발행 성능 곡선 조회·선택(/api/benchmarks, K1~K3)은
 * 제외하고, 가격 관리·원문 근거·감사·철회 경로는 로그인 정보를 읽어야 하므로 다시 포함한다. 예약 수집(/api/internal)은
 * 사용자 세션 대신 CRON_SECRET만 사용하므로 제외한다.
 */
export const config = {
  matcher: [
    '/api/((?!health(?:/|$)|catalog(?:/|$)|benchmarks(?:/|$)|internal(?:/|$)|shared-revision(?:/|$)|webhooks(?:/|$)).*)',
    '/api/catalog/(change-sets|evidence|audit|sources|model-performance)(.*)',
    '/api/catalog/releases/([^/]+)/withdraw',
  ],
}
