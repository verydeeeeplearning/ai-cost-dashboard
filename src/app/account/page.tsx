import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { AccountClient } from './account-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }

/** 로그인 기능을 연결한 환경에서만 내 계정 화면을 제공한다. */
export default function AccountPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
    notFound()
  }
  return <AccountClient />
}
