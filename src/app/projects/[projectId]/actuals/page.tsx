import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ActualsPageClient } from './actuals-page-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ActualsPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ projectId: string }>
  readonly searchParams: Promise<{ baselineId?: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  const [{ projectId }, { baselineId }] = await Promise.all([params, searchParams])
  return (
    <ActualsPageClient
      key={`${projectId}:${baselineId ?? ''}`}
      projectId={projectId}
      {...(baselineId === undefined ? {} : { initialBaselineId: baselineId })}
    />
  )
}
