'use client'
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import type { SharedRevisionDto } from '@/application/platform/dtos/sharing'
import { SharedRevision } from '@/presentation/components/platform/shared-revision'
import { downloadFile } from '@/presentation/components/download-file'
import { PENDING_PUBLIC_TOKEN } from './shared-token'

const SharedCopyControls = dynamic(
  () => import('./shared-copy-controls').then((module) => module.SharedCopyControls),
  { ssr: false },
)
export function SharedPageClient({ authEnabled }: { readonly authEnabled: boolean }) {
  const store = useScenarioStore(),
    router = useRouter()
  const [token, setToken] = useState<string | null>(null),
    [data, setData] = useState<{ token: string; value: SharedRevisionDto } | null>(null),
    [failedToken, setFailedToken] = useState<string | null>(null),
    [version, setVersion] = useState(0)
  useEffect(() => {
    const read = () => {
      let value = new URLSearchParams(window.location.hash.slice(1)).get('link')
      let pending: string | null = null
      try {
        pending = sessionStorage.getItem(PENDING_PUBLIC_TOKEN)
        sessionStorage.removeItem(PENDING_PUBLIC_TOKEN)
      } catch {
        /* 저장소 접근 없이 fragment의 링크는 조회할 수 있다. */
      }
      if (!value) {
        value = pending
        if (value)
          history.replaceState(
            null,
            '',
            `${window.location.pathname}${window.location.search}#link=${value}`,
          )
      }
      setToken(value)
      setVersion((v) => v + 1)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => {
    if (token === null) {
      return
    }
    let active = true
    void fetch('/api/shared-revision', {
      headers: { 'X-Share-Token': token },
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('공개 조회 실패')
        return response.json() as Promise<SharedRevisionDto>
      })
      .then(
        (data) => {
          if (active) {
            setData({ token, value: data })
            setFailedToken(null)
          }
        },
        () => {
          if (active) {
            setData(null)
            setFailedToken(token)
          }
        },
      )
    return () => {
      active = false
    }
  }, [token, version])
  async function exportFile(format: 'json' | 'csv') {
    if (!token) return
    const response = await fetch(`/api/shared-revision/export?format=${format}`, {
      headers: { 'X-Share-Token': token },
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) {
      setFailedToken(token)
      return
    }
    downloadFile({
      content: await response.text(),
      mimeType: response.headers.get('Content-Type') ?? 'text/plain',
      fileName:
        response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ??
        `ai-cost-shared.${format}`,
    })
  }
  const revision = data?.token === token ? data.value : null
  const error = (version > 0 && !token) || (failedToken !== null && failedToken === token)
  return (
    <SharedRevision
      revision={revision}
      error={error}
      onOpenBrowserCopy={() => {
        if (revision) {
          store.replaceScenario(revision.input)
          router.push('/')
        }
      }}
      onExport={(format) =>
        void exportFile(format).catch(() => {
          if (token) setFailedToken(token)
        })
      }
      copyControls={
        authEnabled && revision && token ? (
          <SharedCopyControls revision={revision} token={token} />
        ) : null
      }
    />
  )
}
