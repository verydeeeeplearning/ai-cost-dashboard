'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  platformScreenError,
  type PlatformScreenError,
} from '@/presentation/platform/platform-error'

const newKey = () => crypto.randomUUID()
/** 화면별 명령은 고정 본문·키를 보관하고 범위를 떠나면 응답과 후속 이동을 버립니다. */
export function useCustomerMutation(scopeKey: string, createKey: () => string = newKey) {
  const active = useRef(true),
    busy = useRef(false),
    controllers = useRef(new Set<AbortController>())
  const command = useRef<{ signature: string; key: string; body: unknown } | null>(null)
  const [pending, setPending] = useState(false),
    [error, setError] = useState<PlatformScreenError | null>(null),
    [message, setMessage] = useState('')
  useEffect(() => {
    active.current = true
    const scopeControllers = controllers.current
    return () => {
      active.current = false
      for (const controller of scopeControllers) controller.abort()
      scopeControllers.clear()
    }
  }, [scopeKey])
  const inputChanged = useCallback(() => {
    command.current = null
    setError(null)
    setMessage('')
  }, [])
  async function run<TBody, TResult>(
    action: string,
    body: TBody,
    request: (body: TBody, key: string, signal: AbortSignal) => Promise<TResult>,
    onSuccess: (value: TResult) => void,
  ) {
    if (busy.current || !active.current) return
    const signature = canonicalJson({ scopeKey, action, body })
    if (command.current?.signature !== signature)
      command.current = { signature, key: createKey(), body: structuredClone(body) }
    const snapshot = command.current,
      controller = new AbortController()
    controllers.current.add(controller)
    busy.current = true
    setPending(true)
    setError(null)
    setMessage('')
    try {
      const value = await request(snapshot.body as TBody, snapshot.key, controller.signal)
      if (!active.current || controller.signal.aborted) return
      onSuccess(value)
      if (active.current && !controller.signal.aborted) setMessage('서버 응답을 확인했습니다.')
    } catch (caught) {
      if (active.current && !controller.signal.aborted) setError(platformScreenError(caught))
    } finally {
      controllers.current.delete(controller)
      busy.current = false
      if (active.current && !controller.signal.aborted) setPending(false)
    }
  }
  async function read<T>(
    request: (signal: AbortSignal) => Promise<T>,
    onSuccess: (value: T) => void,
  ) {
    if (busy.current || !active.current) return
    const controller = new AbortController()
    controllers.current.add(controller)
    busy.current = true
    setPending(true)
    setError(null)
    try {
      const value = await request(controller.signal)
      if (active.current && !controller.signal.aborted) onSuccess(value)
    } catch (caught) {
      if (active.current && !controller.signal.aborted) setError(platformScreenError(caught))
    } finally {
      controllers.current.delete(controller)
      busy.current = false
      if (active.current && !controller.signal.aborted) setPending(false)
    }
  }
  return { pending, error, message, run, read, inputChanged }
}
