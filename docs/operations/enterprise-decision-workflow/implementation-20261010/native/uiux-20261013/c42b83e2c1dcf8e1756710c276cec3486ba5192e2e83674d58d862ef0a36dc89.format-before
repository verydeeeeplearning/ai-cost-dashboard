'use client'

import Link from 'next/link'
import { useRef } from 'react'
import type { EnterpriseShellWorkspaceContext } from '@/application/enterprise/dtos/ui-editing'
import { enterpriseContextHref } from './enterprise-shell'
import { serverScreenNames, type ServerScreenId } from './server-screen-definitions'
import styles from './server-screen-navigation.module.css'
import screenStyles from './screens.module.css'

const groups = [
  { name: '업무와 비교', screens: ['overview', 'service', 'comparison', 'economics'] },
  { name: '운영과 투자', screens: ['operations', 'resources', 'contracts', 'portfolio'] },
  { name: '검토와 자료', screens: ['reviews', 'actuals', 'product'] },
] as const

export interface ServerScreenNavigationEvent {
  preventDefault(): void
}

export function ServerScreenNavigation({
  screenId,
  context,
  onNavigate,
}: {
  readonly screenId: ServerScreenId
  readonly context?: EnterpriseShellWorkspaceContext
  readonly onNavigate?: (href: string, event: ServerScreenNavigationEvent) => void
}) {
  const summary = useRef<HTMLElement>(null)
  return (
    <details
      className={styles.navigation}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.currentTarget.open = false
        summary.current?.focus()
      }}
    >
      <summary ref={summary} className={styles.summary}>
        {serverScreenNames[screenId]} · 화면 이동
      </summary>
      <nav aria-label="서버 11개 화면" className={styles.groups}>
        {groups.map((group) => (
          <div role="group" aria-label={group.name} className={styles.group} key={group.name}>
            <strong>{group.name}</strong>
            {group.screens.map((id) => {
              const href = enterpriseContextHref(
                `/enterprise/synthetic-server/screens/${id}`,
                context,
              )
              return (
                <Link
                  key={id}
                  href={href}
                  className={screenStyles.button}
                  aria-current={id === screenId ? 'page' : undefined}
                  onNavigate={onNavigate ? (event) => onNavigate(href, event) : undefined}
                >
                  {serverScreenNames[id]}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>
    </details>
  )
}
