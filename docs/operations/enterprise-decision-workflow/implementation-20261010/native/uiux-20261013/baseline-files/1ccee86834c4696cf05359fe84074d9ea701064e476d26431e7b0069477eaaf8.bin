import type { ReactNode } from 'react'
import { EnterpriseDemoStateProvider } from '../demo-state'

export default async function EnterpriseOrganizationLayout({
  children,
  params,
}: {
  readonly children: ReactNode
  readonly params: Promise<{ organizationId: string }>
}) {
  const { organizationId } = await params
  return organizationId === 'demo' ? (
    <EnterpriseDemoStateProvider>{children}</EnterpriseDemoStateProvider>
  ) : (
    children
  )
}
