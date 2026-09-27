import { clerkMiddleware } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { authorizedParties } from '@/infrastructure/auth/authorized-parties'

const clerkProxy =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
    ? clerkMiddleware({ authorizedParties: authorizedParties(process.env) })
    : null

/** 공개 경로는 Proxy에 들어오지 않고, 인증 미설정 시 보호 경로도 통과시켜 API가 503을 반환한다. */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  return clerkProxy === null ? NextResponse.next() : clerkProxy(request, event)
}

export const config = {
  matcher: '/api/((?!health(?:/|$)|catalog(?:/|$)|shared-revision(?:/|$)|webhooks(?:/|$)).*)',
}
