import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ChangeSetDetailClient } from './change-set-detail-client'

export const metadata: Metadata = {
  title: '가격 변경 세트',
  robots: { index: false, follow: false },
}
export default async function ChangeSetPage({
  params,
}: {
  readonly params: Promise<{ changeSetId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <ChangeSetDetailClient changeSetId={(await params).changeSetId} />
}
