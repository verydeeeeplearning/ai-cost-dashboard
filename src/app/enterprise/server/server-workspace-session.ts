import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
export const localSyntheticToken = async () =>
  typeof window !== 'undefined' &&
  ['127.0.0.1', 'localhost'].includes(window.location.hostname) &&
  window.location.port === (process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT ?? '3188')
    ? 'synthetic-session'
    : null
export const serverWorkspaceApi = new PlatformApiClient({ getToken: localSyntheticToken })
/** 참조 ID만 보관한다. 결과·권한·금액은 방문할 때마다 서버에서 다시 받는다. */
export function rememberServerRef(name: string, id: string) {
  sessionStorage.setItem(`enterprise-server-ref:${name}`, id)
  const url = new URL(window.location.href)
  url.searchParams.set(name, id)
  window.history.replaceState(window.history.state, '', url)
}
export function serverRef(name: string) {
  return (
    new URL(window.location.href).searchParams.get(name) ??
    sessionStorage.getItem(`enterprise-server-ref:${name}`)
  )
}
export function useServerCommand(clear: () => void) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const running = useRef(false),
    abort = useRef<AbortController | null>(null),
    clearRef = useRef(clear),
    last = useRef<((signal: AbortSignal) => Promise<void>) | null>(null),
    keys = useRef(new Map<string, { body: string; key: string }>())
  useEffect(() => {
    clearRef.current = clear
  }, [clear])
  useEffect(
    () => () => {
      abort.current?.abort()
      running.current = false
    },
    [],
  )
  const key = (name: string, body: unknown) => {
    const text = JSON.stringify(body),
      previous = keys.current.get(name)
    if (previous?.body === text) return previous.key
    const value = crypto.randomUUID()
    keys.current.set(name, { body: text, key: value })
    return value
  }
  const run = useCallback(async (work: (signal: AbortSignal) => Promise<void>) => {
    if (running.current) return
    running.current = true
    last.current = work
    setBusy(true)
    setError('')
    const controller = new AbortController()
    abort.current = controller
    try {
      await work(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) {
        clearRef.current()
        setError(
          e instanceof PlatformApiError
            ? `${e.code} · HTTP ${e.status} · 요청 ${e.requestId ?? '없음'} · 입력 보존`
            : e instanceof Error
              ? e.message
              : '서버 요청 실패',
        )
      }
    } finally {
      if (abort.current === controller) {
        running.current = false
        if (!controller.signal.aborted) setBusy(false)
      }
    }
  }, [])
  return {
    busy,
    error,
    run,
    key,
    retry: () => {
      if (last.current) void run(last.current)
    },
  }
}

export function useServerInitialLoad(
  work: (signal: AbortSignal) => Promise<void>,
  run: (work: (signal: AbortSignal) => Promise<void>) => Promise<void>,
) {
  const workRef = useRef(work)
  useEffect(() => {
    workRef.current = work
  }, [work])
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void run((signal) => workRef.current(signal))
    })
    return () => {
      active = false
    }
  }, [run])
}
