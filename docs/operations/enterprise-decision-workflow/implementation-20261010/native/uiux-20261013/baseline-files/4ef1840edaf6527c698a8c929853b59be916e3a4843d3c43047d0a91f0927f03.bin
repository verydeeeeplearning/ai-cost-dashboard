import { notFound, redirect } from 'next/navigation'
import { DemoOverviewClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
  searchParams = Promise.resolve({}),
}: {
  readonly params: Promise<{ organizationId: string }>
  readonly searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId } = await params
  const query = await searchParams
  if (organizationId !== 'demo' && query.dataMode === 'demo') {
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        organizationId,
      )
    )
      notFound()
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) value.forEach((item) => next.append(key, item))
      else if (value !== undefined) next.set(key, value)
    }
    redirect(`/enterprise/${organizationId.toLowerCase()}/decision-home?${next}`)
  }
  if (organizationId !== 'demo')
    return <EnterpriseCustomerPage organizationId={organizationId} screen="overview" />

  return <DemoOverviewClient />
}
