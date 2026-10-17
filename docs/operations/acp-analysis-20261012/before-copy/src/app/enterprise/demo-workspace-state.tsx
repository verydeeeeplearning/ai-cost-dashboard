'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  DemoWorkspaceCommand,
  DemoWorkspaceFeedback,
  DemoWorkspaceScope,
  DemoWorkspaceState,
} from '@/application/enterprise/dtos/demo-workspace'
import { BrowserDemoWorkspaceRepository } from '@/infrastructure/persistence/browser-demo-workspace-repository'
export function useDemoWorkspace(scope: DemoWorkspaceScope): DemoWorkspaceFeedback {
  const [repository] = useState(() => new BrowserDemoWorkspaceRepository()),
    [state, setState] = useState<DemoWorkspaceState | null>(null),
    [loading, setLoading] = useState(true),
    [initialized, setInitialized] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const busy = useRef(false),
    active = useRef(false),
    pending = useRef<{ body: string; operationId: string } | null>(null)
  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const next = await repository.read(scope)
      if (active.current) {
        setState(next)
        setError('')
      }
    } catch (caught) {
      if (active.current)
        setError(caught instanceof Error ? caught.message : '기록 조회 실패 · 입력은 유지됩니다.')
    } finally {
      if (active.current) setLoading(false)
    }
  }, [repository, scope])
  useEffect(() => {
    active.current = true
    void repository
      .read(scope)
      .then((next) => {
        if (active.current) {
          setState(next)
          setError('')
          setLoading(false)
          setInitialized(true)
        }
      })
      .catch((caught) => {
        if (active.current) {
          setError(caught instanceof Error ? caught.message : '시연 기록 조회 실패')
          setLoading(false)
          setInitialized(true)
        }
      })
    return () => {
      active.current = false
    }
  }, [repository, scope])
  async function save(command: DemoWorkspaceCommand): Promise<boolean> {
    if (busy.current || loading || !state) return false
    busy.current = true
    setSaving(true)
    try {
      const body = JSON.stringify(command)
      if (pending.current?.body !== body)
        pending.current = { body, operationId: crypto.randomUUID() }
      const next = await repository.append(
        scope,
        command,
        pending.current.operationId,
        state.generation,
      )
      if (active.current) {
        setState(next)
        setError('')
        setMessage(
          '이 브라우저에 합성 시연 기록을 저장했습니다. 서버 저장·실제 고객 실적이 아닙니다.',
        )
      }
      return true
    } catch (caught) {
      if (active.current)
        setError(caught instanceof Error ? caught.message : '시연 저장 실패 · 입력은 유지됩니다.')
      return false
    } finally {
      busy.current = false
      if (active.current) setSaving(false)
    }
  }
  return { state, initialized, loading, saving, error, message, save, reload }
}
