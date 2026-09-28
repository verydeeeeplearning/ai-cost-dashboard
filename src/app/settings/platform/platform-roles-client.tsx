'use client'
import { useAuth } from '@clerk/nextjs'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { MeDto } from '@/application/platform/dtos/me'
import type { PlatformRoleUserDto } from '@/application/platform/dtos/platform-roles'
import { PlatformRoles } from '@/presentation/components/platform/platform-roles'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { listAllPages } from '@/app/platform-pages'
import { usePlatformApiClient } from '@/app/platform-services'

/** 역할 조회 결과는 현재 Clerk 사용자와 앱 사용자에 바인딩한다. */
export function PlatformRolesClient() {
  const { isLoaded, isSignedIn, userId } = useAuth()
  const api = usePlatformApiClient()
  const [state, setState] = useState<{
    subject: string
    me: MeDto | null
    error: string | null
  } | null>(null)
  const current = state?.subject === userId ? state : null
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return
    let active = true
    void Promise.resolve()
      .then(async () => {
        const initial = await api.request<MeDto>('/api/me')
        const me = initial.provisioned
          ? initial
          : await api.request<MeDto>('/api/me', { method: 'POST', body: {} })
        if (active) setState({ subject: userId, me, error: null })
      })
      .catch((cause) => {
        if (active)
          setState({ subject: userId, me: null, error: platformScreenError(cause).message })
      })
    return () => {
      active = false
    }
  }, [isLoaded, isSignedIn, userId, api])
  if (!isLoaded) return <p>로그인 상태를 확인하는 중이다.</p>
  if (!isSignedIn)
    return (
      <div>
        <h1>플랫폼 역할 관리</h1>
        <p>역할 관리를 사용하려면, 로그인한다.</p>
        <Link href="/sign-in?redirect_url=/settings/platform">로그인</Link>
      </div>
    )
  if (current?.error) return <p role="alert">{current.error}</p>
  if (current?.me === undefined || current.me === null) return <p>계정 권한을 확인하는 중이다.</p>
  const me = current.me
  return (
    <PlatformRoles
      key={me.user?.id ?? userId}
      isAdmin={me.platformRoles.includes('platform_admin')}
      onLookup={(query) => {
        const parameters = new URLSearchParams(
          query.userId === undefined ? { email: query.email ?? '' } : { userId: query.userId },
        )
        return listAllPages<PlatformRoleUserDto>(api, '/api/platform/roles?' + parameters, null)
      }}
      onChange={(targetUserId, grant, reason) =>
        api.request<PlatformRoleUserDto>(
          '/api/platform/roles/' +
            encodeURIComponent(targetUserId) +
            (grant ? '/grant' : '/revoke'),
          { method: 'POST', body: { role: 'price_publisher', reason } },
        )
      }
    />
  )
}
