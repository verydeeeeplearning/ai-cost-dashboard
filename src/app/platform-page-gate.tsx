'use client'
import Link from 'next/link'
import type { ReactNode } from 'react'
import styles from '@/presentation/components/platform/platform-projects.module.css'

/** 로그인·로딩·실패 상태에서도 제목과 복구 동작을 표시한다. */
export function PlatformPageGate({
  title,
  path,
  loaded,
  signedIn,
  error,
  loading,
  onRetry,
  children,
}: {
  readonly title: string
  readonly path: string
  readonly loaded: boolean
  readonly signedIn: boolean | undefined
  readonly error?: string | null
  readonly loading: boolean
  readonly onRetry?: () => void
  readonly children: ReactNode
}) {
  if (!loaded)
    return (
      <div className={styles.page}>
        <h1>{title}</h1>
        <p role="status">로그인 상태를 확인하는 중이다.</p>
      </div>
    )
  if (!signedIn)
    return (
      <div className={styles.page}>
        <h1>{title}</h1>
        <p>{title}를 보려면, 로그인한다. 조회 화면은 로그인 없이 사용할 수 있다.</p>
        <Link href={`/sign-in?redirect_url=${encodeURIComponent(path)}`}>로그인</Link>
      </div>
    )
  if (error)
    return (
      <div className={styles.page}>
        <h1>{title}</h1>
        <p role="alert">{error}</p>
        {onRetry ? (
          <button type="button" onClick={onRetry}>
            다시 시도
          </button>
        ) : null}
      </div>
    )
  if (loading)
    return (
      <div className={styles.page}>
        <h1>{title}</h1>
        <p role="status">{title}를 불러오는 중이다.</p>
      </div>
    )
  return children
}
