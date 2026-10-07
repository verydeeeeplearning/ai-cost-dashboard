import { notFound } from 'next/navigation'
import { DemoContractClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
}: {
  readonly params: Promise<{ organizationId: string; contractId: string }>
}) {
  const { organizationId, contractId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="contract"
        entityId={contractId}
      />
    )
  if (contractId !== 'contract-b') notFound()
  return <DemoContractClient />
}
