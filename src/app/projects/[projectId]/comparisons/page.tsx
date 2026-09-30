import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ComparisonsPageClient } from './comparisons-page-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ComparisonsPage({
  params,
}: {
  readonly params: Promise<{ projectId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <ComparisonsPageClient projectId={(await params).projectId} />
}
