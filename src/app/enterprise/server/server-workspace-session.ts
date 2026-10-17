import { useCallback, useEffect, useRef, useState } from 'react'
import {
  serverCommandErrorMessage,
  type ServerCommandErrorDetails,
} from '@/presentation/enterprise/server-command-error-view'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
export const localSyntheticToken = async () => {
  if (
    typeof window === 'undefined' ||
    window.location.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(window.location.hostname)
  )
    return null
  const ports = (process.env.NEXT_PUBLIC_ENTERPRISE_SYNTHETIC_PORT ?? '3188').split(',')
  if (
    ports.length > 5 ||
    new Set(ports).size !== ports.length ||
    ports.some((port) => !/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
  )
    return null
  return ports.includes(window.location.port) ? 'synthetic-session' : null
}
export const serverWorkspaceApi = new PlatformApiClient({ getToken: localSyntheticToken })
function referenceKey(name: string) {
  const query = new URL(window.location.href).searchParams
  const keys = ['organizationId', 'dataMode', 'presentationSession', 'dataset', 'presentationCase']
  if (
    !query.has('presentationSession') &&
    !query.has('presentationCase') &&
    window.location.pathname !== '/enterprise/presentation'
  )
    return `enterprise-server-ref:${name}`
  if (keys.some((k) => query.getAll(k).length !== 1 || !query.get(k))) return null
  return `enterprise-server-ref:${keys.map((k) => encodeURIComponent(query.get(k)!)).join(':')}:${name}`
}
/** 참조 ID만 보관한다. 결과·권한·금액은 방문할 때마다 서버에서 다시 받는다. */
export function rememberServerRef(name: string, id: string) {
  const key = referenceKey(name)
  if (!key) throw new Error('현재 사례의 저장 문맥이 없습니다.')
  sessionStorage.setItem(key, id)
  const url = new URL(window.location.href)
  url.searchParams.set(name, id)
  window.history.replaceState(window.history.state, '', url)
}
export function serverRef(name: string) {
  const key = referenceKey(name)
  if (!key) return null
  return new URL(window.location.href).searchParams.get(name) ?? sessionStorage.getItem(key)
}
export function useServerCommand(clear: (error?: unknown) => void) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [errorDetails, setErrorDetails] = useState<ServerCommandErrorDetails | null>(null)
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
    setErrorDetails(null)
    const controller = new AbortController()
    abort.current = controller
    try {
      await work(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) {
        clearRef.current(e)
        if (e instanceof PlatformApiError) {
          const details = { code: e.code, status: e.status, requestId: e.requestId }
          setErrorDetails(details)
          setError(serverCommandErrorMessage(details))
        } else {
          setError(
            e instanceof TypeError
              ? '처리 결과를 확인하지 못했습니다. 표시 결과를 초기화했습니다. 같은 요청으로 다시 확인할 수 있습니다.'
              : e instanceof Error
                ? e.message
                : '요청을 처리하지 못했습니다. 현재 기록을 다시 확인하세요.',
          )
        }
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
    errorDetails,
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
