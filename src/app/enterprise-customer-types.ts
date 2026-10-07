export interface EnterpriseCustomerPageProps {
  readonly organizationId: string
  readonly screen:
    | 'overview'
    | 'service'
    | 'decision'
    | 'economics'
    | 'operations'
    | 'actuals'
    | 'commercial'
    | 'resource'
    | 'contract'
    | 'portfolio'
    | 'review'
  readonly entityId?: string
}
