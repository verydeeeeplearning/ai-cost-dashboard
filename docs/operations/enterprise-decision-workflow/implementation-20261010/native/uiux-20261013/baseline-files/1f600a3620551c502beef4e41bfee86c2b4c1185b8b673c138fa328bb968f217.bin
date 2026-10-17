import { notFound } from 'next/navigation'
import { DemoReviewClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string; portfolioId: string }>
  readonly searchParams?: Promise<{ review?: string | string[] }>
}) {
  const { organizationId, portfolioId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="review"
        entityId={portfolioId}
      />
    )
  if (portfolioId !== 'q4-review') notFound()
  const query = await searchParams
  return (
    <DemoReviewClient reviewId={typeof query?.review === 'string' ? query.review : undefined} />
  )
}
