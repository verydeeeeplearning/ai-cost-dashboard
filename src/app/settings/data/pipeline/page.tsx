import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PipelineManagementClient } from './pipeline-management-client'
export const metadata: Metadata = {
  title: '공개 자료 파이프라인',
  robots: { index: false, follow: false },
}
export default function PipelineManagementPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <PipelineManagementClient />
}
