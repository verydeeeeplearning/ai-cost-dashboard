'use client'

import { SignedIn, SignedOut, SignInButton, UserButton } from '@clerk/nextjs'
import styles from './auth-area.module.css'

/** Clerk 로드 전후에 문맥 막대가 같은 공간을 차지하도록 고정 폭 영역 안에 표시한다. */
export function AuthArea() {
  return (
    <>
      <SignedOut>
        <SignInButton mode="redirect">
          <button className={styles.signIn} type="button">
            로그인
          </button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <UserButton />
      </SignedIn>
    </>
  )
}
