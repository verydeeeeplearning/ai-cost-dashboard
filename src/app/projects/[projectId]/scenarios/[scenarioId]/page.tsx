import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ScenarioPageClient } from './scenario-page-client'
export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ScenarioHistoryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ projectId: string; scenarioId: string }>
  readonly searchParams: Promise<{ revision?: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  const [{ projectId, scenarioId }, { revision }] = await Promise.all([params, searchParams])
  return (
    <ScenarioPageClient
      projectId={projectId}
      scenarioId={scenarioId}
      selectedRevisionId={revision}
    />
  )
}
