import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AuditLogClient } from './audit-log-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }

/** Clerk를 연결한 환경에서 현재 조직의 감사 기록 화면을 제공한다. */
export default function AuditPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
    notFound()
  }
  return <AuditLogClient />
}
