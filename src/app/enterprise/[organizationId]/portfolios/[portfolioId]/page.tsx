import { notFound } from 'next/navigation'
import { PortfolioClient } from './portfolio-client'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function PortfolioPage({
  params,
}: {
  readonly params: Promise<{ organizationId: string; portfolioId: string }>
}) {
  const { organizationId, portfolioId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="portfolio"
        entityId={portfolioId}
      />
    )
  if (portfolioId !== 'q4-review') notFound()
  return <PortfolioClient />
}
