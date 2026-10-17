export type EnterpriseDemoScopeKey = 'PF-Q4' | 'B-CASH' | 'OPS-MONTH' | 'P-PRODUCT'
export type EnterpriseNavigationArea =
  'home' | 'case' | 'cost' | 'resource' | 'investment' | 'evidence'
export interface EnterpriseScreenContextDto {
  readonly title: string
  readonly periodLabel: string
  readonly dataMode: 'demo' | 'customer'
  readonly scopeKey?: EnterpriseDemoScopeKey
  readonly actions: { readonly freeze: { readonly reason: string } }
}
export const DEMO_SCREEN_PATHS = {
  overview: '/enterprise/demo',
  service: '/enterprise/demo/services/support',
  decision: '/enterprise/demo/decision-cases/assist',
  economics: '/enterprise/demo/decision-cases/assist/economics',
  operations: '/enterprise/demo/services/support/operations',
  resource: '/enterprise/demo/resources/shared-eval',
  contract: '/enterprise/demo/commercial-contracts/contract-b',
  portfolio: '/enterprise/demo/portfolios/q4-review',
  review: '/enterprise/demo/portfolios/q4-review/review',
  actuals: '/enterprise/demo/services/support/actuals',
  product: '/enterprise/demo/services/commercial/commercial',
} as const
