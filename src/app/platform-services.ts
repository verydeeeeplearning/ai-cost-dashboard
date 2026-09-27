'use client'

import { useAuth } from '@clerk/nextjs'
import { useMemo } from 'react'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

/** Clerk의 현재 세션 토큰을 플랫폼 API 클라이언트에 연결한다. */
export function usePlatformApiClient(): PlatformApiClient {
  const { getToken } = useAuth()
  return useMemo(() => new PlatformApiClient({ getToken }), [getToken])
}
