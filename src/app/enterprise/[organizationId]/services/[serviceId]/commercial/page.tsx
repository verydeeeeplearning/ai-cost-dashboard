import { notFound } from 'next/navigation'
import { DemoProductClient } from '@/app/enterprise/demo-screen-clients'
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
        screen="commercial"
        entityId={serviceId}
      />
    )
  if (serviceId !== 'commercial') notFound()
  return <DemoProductClient />
}
