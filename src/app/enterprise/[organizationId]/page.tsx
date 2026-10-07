import { DemoOverviewClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
}: {
  readonly params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  if (organizationId !== 'demo')
    return <EnterpriseCustomerPage organizationId={organizationId} screen="overview" />

  return <DemoOverviewClient />
}
