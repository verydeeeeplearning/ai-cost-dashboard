import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CatalogManagementClient } from './catalog-management-client'

export const metadata: Metadata = { title: '가격 관리', robots: { index: false, follow: false } }

/** Clerk를 연결한 환경에서 공개 가격과 조직 계약 단가의 관리 화면을 제공한다. */
export default function CatalogManagementPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <CatalogManagementClient />
}
