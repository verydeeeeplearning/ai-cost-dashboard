import { notFound, redirect } from 'next/navigation'
import { DemoEconomicsClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
  searchParams = Promise.resolve({}),
}: {
  readonly params: Promise<{ organizationId: string; caseId: string }>
  readonly searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId, caseId } = await params
  const query = await searchParams
  if (organizationId !== 'demo' && query.dataMode === 'demo') {
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
    if (!uuid.test(organizationId) || !uuid.test(caseId)) notFound()
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item) => next.append(key, item))
      else if (value !== undefined) next.set(key, value)
    }
    redirect(
      `/enterprise/${organizationId.toLowerCase()}/decision-cases/${caseId.toLowerCase()}/workspace?${next}#decision-comparison`,
    )
  }
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="economics"
        entityId={caseId}
      />
    )
  if (caseId !== 'assist') notFound()
  return <DemoEconomicsClient />
}
