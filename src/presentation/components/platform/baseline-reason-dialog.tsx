'use client'
import { useRef, useState, type ReactNode } from 'react'
import { SideDrawer } from '../side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './platform-projects.module.css'

/** 승인·철회 사유를 받고, 응답 손실 뒤 같은 본문을 재전송할 때 멱등 키를 보존한다. */
export function BaselineReasonDialog({
  mode,
  children,
  onSubmit,
  onClose,
  onConflict,
}: {
  readonly mode: 'approve' | 'withdraw'
  readonly children?: ReactNode
  readonly onSubmit: (reason: string, idempotencyKey: string) => Promise<void>
  readonly onClose: () => void
  readonly onConflict?: () => void
}) {
  const [reason, setReason] = useState(''),
    [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(null)
  const request = useRef<{ reason: string; key: string } | null>(null)
  const title = mode === 'approve' ? '승인 예산으로 승인' : '승인 예산 철회'
  return (
    <SideDrawer
      title={title}
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          const normalized = reason.trim()
          if (!normalized || pending) return
          const previous = request.current
          const next =
            previous?.reason === normalized
              ? previous
              : { reason: normalized, key: crypto.randomUUID() }
          request.current = next
          setPending(true)
          setError(null)
          void onSubmit(next.reason, next.key)
            .then(onClose, (cause: unknown) => setError(platformScreenError(cause)))
            .finally(() => setPending(false))
        }}
      >
        {children}
        {mode === 'withdraw' ? (
          <p>철회하면, 프로젝트에 현재 승인 예산이 없다. 승인 금액과 이력은 유지한다.</p>
        ) : (
          <p>완전한 실행의 금액을 고정한다. 현재 승인 예산이 있으면, 이전 승인을 대체한다.</p>
        )}
        <label>
          사유
          <textarea
            required
            maxLength={500}
            rows={4}
            value={reason}
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error ? <p role="alert">{error.message}</p> : null}
        {error?.code === 'BASELINE_CONFLICT' ? (
          <button
            type="button"
            onClick={() => {
              onConflict?.()
              onClose()
            }}
          >
            현재 승인 확인
          </button>
        ) : null}
        <button type="submit" disabled={!reason.trim() || pending}>
          {pending ? '처리 중' : mode === 'approve' ? '승인하기' : '철회하기'}
        </button>
      </form>
    </SideDrawer>
  )
}
