import { notFound, redirect } from 'next/navigation'
import { PortfolioClient } from './portfolio-client'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function PortfolioPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string; portfolioId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId, portfolioId } = await params
  const query = await searchParams
  if (organizationId !== 'demo' && query.dataMode === 'demo') {
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
    if (!uuid.test(organizationId) || !uuid.test(portfolioId)) notFound()
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item) => next.append(key, item))
      else if (value !== undefined) next.set(key, value)
    }
    redirect(
      `/enterprise/${organizationId.toLowerCase()}/portfolios/${portfolioId.toLowerCase()}/decision?${next}`,
    )
  }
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
