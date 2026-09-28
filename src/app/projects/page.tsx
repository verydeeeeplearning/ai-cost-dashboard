import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProjectListClient } from './project-list-client'
export const metadata: Metadata = { title: '프로젝트', robots: { index: false, follow: false } }
export default function ProjectsPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <ProjectListClient />
}
