import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ActualsPageClient } from './actuals-page-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ActualsPage({
  params,
}: {
  readonly params: Promise<{ projectId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <ActualsPageClient projectId={(await params).projectId} />
}
