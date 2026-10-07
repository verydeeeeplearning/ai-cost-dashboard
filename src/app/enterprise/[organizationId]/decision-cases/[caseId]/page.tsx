import { notFound } from 'next/navigation'
import { DemoComparisonClient } from '@/app/enterprise/demo-screen-clients'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'

export default async function Page({
  params,
}: {
  readonly params: Promise<{ organizationId: string; caseId: string }>
}) {
  const { organizationId, caseId } = await params
  if (organizationId !== 'demo')
    return (
      <EnterpriseCustomerPage organizationId={organizationId} screen="decision" entityId={caseId} />
    )
  if (caseId !== 'assist') notFound()
  return <DemoComparisonClient />
}
