import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { StoredReportClient } from './stored-report-client'
export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function StoredReportPage({
  params,
}: {
  readonly params: Promise<{ runId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  const { runId } = await params
  return <StoredReportClient runId={runId} />
}
