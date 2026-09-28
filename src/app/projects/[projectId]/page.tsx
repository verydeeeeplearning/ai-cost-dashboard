import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProjectDetailClient } from './project-detail-client'
export const metadata: Metadata = { robots: { index: false, follow: false } }
export default async function ProjectPage({
  params,
}: {
  readonly params: Promise<{ projectId: string }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  const { projectId } = await params
  return <ProjectDetailClient projectId={projectId} />
}
