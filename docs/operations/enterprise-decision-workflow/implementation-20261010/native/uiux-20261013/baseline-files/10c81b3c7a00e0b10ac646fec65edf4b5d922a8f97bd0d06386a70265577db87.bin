import { notFound } from 'next/navigation'
import { DemoResourceClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
}: {
  readonly params: Promise<{ organizationId: string; resourceId: string }>
}) {
  const { organizationId, resourceId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="resource"
        entityId={resourceId}
      />
    )
  if (resourceId !== 'shared-eval') notFound()
  return <DemoResourceClient />
}
