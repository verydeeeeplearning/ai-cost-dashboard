import { notFound } from 'next/navigation'
import { DemoOperationsClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
}: {
  readonly params: Promise<{ organizationId: string; serviceId: string }>
}) {
  const { organizationId, serviceId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="operations"
        entityId={serviceId}
      />
    )
  if (serviceId !== 'support') notFound()
  return <DemoOperationsClient />
}
