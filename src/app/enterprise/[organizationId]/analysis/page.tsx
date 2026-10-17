import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { PublicAnalysisClient } from '@/app/enterprise/public-analysis-client'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId } = await params
  const query = await searchParams
  if (
    (organizationId !== 'demo' && !uuid.test(organizationId)) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer')
  )
    notFound()
  return (
    <Suspense fallback={<p role="status">공개 분석 자료를 불러오는 중입니다.</p>}>
      <PublicAnalysisClient
        organizationId={organizationId.toLowerCase()}
        dataMode={query.dataMode === 'customer' ? 'customer' : 'demo'}
      />
    </Suspense>
  )
}
