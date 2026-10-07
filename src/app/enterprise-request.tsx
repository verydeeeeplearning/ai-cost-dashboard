'use client'

import { useEffect, useState, type ReactNode } from 'react'
import {
  platformScreenError,
  type PlatformScreenError,
} from '@/presentation/platform/platform-error'

interface EnterpriseRequestProps<T> {
  /** 사용자·조직·권한·자료 모드·대상·고정 개정·조회 조건을 모두 포함합니다. */
  readonly requestKey: string
  readonly load: (signal: AbortSignal) => Promise<T>
  readonly children: (value: T) => ReactNode
}
type State<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: T }
  | { readonly status: 'error'; readonly error: PlatformScreenError }

/** 범위 전환은 내부 컴포넌트를 재생성해 이전 자료와 초안 상태를 보관하지 않습니다. */
export function EnterpriseRequest<T>(props: EnterpriseRequestProps<T>) {
  return <RequestForTarget key={props.requestKey} {...props} />
}

function RequestForTarget<T>({ load, children }: EnterpriseRequestProps<T>) {
  const [state, setState] = useState<State<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    void Promise.resolve()
      .then(() => load(controller.signal))
      .then(
        (value) => {
          if (active && !controller.signal.aborted) setState({ status: 'ready', value })
        },
        (error: unknown) => {
          if (active && !controller.signal.aborted)
            setState({ status: 'error', error: platformScreenError(error) })
        },
      )
    return () => {
      active = false
      controller.abort()
    }
  }, [load, attempt])
  if (state.status === 'loading') return <p role="status">자료를 불러오는 중입니다.</p>
  if (state.status === 'error')
    return (
      <section aria-label="조회 오류">
        <p role="alert">{state.error.message}</p>
        {state.error.requestId && <p>요청 ID: {state.error.requestId}</p>}
        <button
          type="button"
          onClick={() => {
            setState({ status: 'loading' })
            setAttempt((value) => value + 1)
          }}
        >
          다시 조회
        </button>
      </section>
    )
  return children(state.value)
}
