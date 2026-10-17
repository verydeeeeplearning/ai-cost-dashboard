'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { EnterpriseShellWorkspaceContext } from '@/application/enterprise/dtos/ui-editing'
import { ServerScreenNavigation } from '@/presentation/enterprise/server-screen-navigation'
import type { ServerScreenId } from '@/presentation/enterprise/server-screen-definitions'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'

/** 이 화면의 명시적 이동 메뉴만 보호합니다. 저장하지 않은 초안을 영구 보관하지 않습니다. */
export function ServerNavigationGuard({
  screenId,
  context,
  dirty,
}: {
  readonly screenId: ServerScreenId
  readonly context?: EnterpriseShellWorkspaceContext
  readonly dirty: boolean
}) {
  const router = useRouter()
  const [destination, setDestination] = useState<string | null>(null)
  return (
    <>
      <ServerScreenNavigation
        screenId={screenId}
        context={context}
        onNavigate={(href, event) => {
          if (!dirty) return
          event.preventDefault()
          setDestination(href)
        }}
      />
      <ScreenDialog
        open={destination !== null}
        title="저장하지 않은 변경이 있습니다"
        onCancel={() => setDestination(null)}
      >
        <p>이동하면 현재 입력한 변경을 잃습니다. 계속 편집하거나 변경을 버리고 이동하세요.</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            autoFocus
            onClick={() => setDestination(null)}
          >
            계속 편집
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              if (destination === null) return
              const href = destination
              setDestination(null)
              router.push(href)
            }}
          >
            변경을 버리고 이동
          </button>
        </div>
      </ScreenDialog>
    </>
  )
}
