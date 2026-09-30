import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ComparisonDetailClient } from './comparison-detail-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ComparisonDetailPage({
  params,
}: {
  readonly params: Promise<{ comparisonId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <ComparisonDetailClient comparisonId={(await params).comparisonId} />
}
