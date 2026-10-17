'use client'

import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { DecisionHomeApiClient } from '@/infrastructure/api-client/decision-home-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import {
  AcpHeaderTools,
  type AcpNotificationState,
} from '@/presentation/components/acp-header-tools'
import { decisionNotificationsOf } from '@/presentation/view-models/decision-notifications'

interface Props {
  readonly api: PlatformApiClient
  readonly scope: EnterpriseScopeDto
  readonly identityKey: string
  readonly screen: ComponentProps<typeof AcpHeaderTools>['screen']
}

export function DecisionHeaderTools(props: Props) {
  return (
    <NotificationTarget
      key={`${props.identityKey}:${props.scope.organizationId}:${props.scope.dataMode}`}
      {...props}
    />
  )
}

function NotificationTarget({ api, scope, identityKey, screen }: Props) {
  const scopeKey = `${identityKey}:${scope.organizationId}:${scope.dataMode}`
  const client = useMemo(() => new DecisionHomeApiClient(api), [api])
  const [notifications, setNotifications] = useState<AcpNotificationState>({
    scopeKey,
    status: 'unavailable',
    message: '알림을 열면 현재 조직에서 허용된 작업을 확인합니다.',
  })
  const request = useRef<AbortController | null>(null)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      request.current?.abort()
      request.current = null
    }
  }, [])

  const read = async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setNotifications({ scopeKey, status: 'loading' })
    try {
      const home = await client.read(scope, 'all', { signal: controller.signal })
      controller.signal.throwIfAborted()
      const items = decisionNotificationsOf(home, scope)
      if (!active.current) return
      setNotifications({
        scopeKey,
        status: 'ready',
        items,
        message: `${scope.dataMode === 'demo' ? '합성 시연 · ' : ''}권한 내 작업의 현재 조회 페이지입니다. 읽지 않은 알림 수가 아닙니다.${home.workItems.nextCursor || !home.workItems.coverage.complete ? ' 전체 작업은 결정 현황에서 확인합니다.' : ''}`,
      })
    } catch (error) {
      if (controller.signal.aborted || !active.current) return
      const restricted = error instanceof PlatformApiError && [401, 403, 404].includes(error.status)
      setNotifications({
        scopeKey,
        status: restricted ? 'restricted' : 'error',
        message: restricted
          ? '현재 조직·작업의 조회 권한을 확인해야 합니다.'
          : '알림을 조회하지 못했습니다. 현재 목록을 비웠습니다. 다시 확인해주세요.',
      })
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  return (
    <AcpHeaderTools
      mode="enterprise"
      screen={screen}
      scopeKey={scopeKey}
      notifications={notifications}
      onOpenNotifications={() => void read()}
      onRetryNotifications={() => void read()}
    />
  )
}
