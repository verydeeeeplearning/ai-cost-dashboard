export type EnterpriseDemoScopeKey = 'PF-Q4' | 'B-CASH' | 'OPS-MONTH' | 'P-PRODUCT'
export type EnterpriseNavigationArea =
  'home' | 'case' | 'analysis' | 'cost' | 'resource' | 'investment' | 'evidence'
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
/** 데모 공간에서 전사 메뉴 항목이 여는 화면이다. 메뉴를 직접 연결하는 화면도 같은 목적지를 사용한다. */
export const DEMO_NAVIGATION_PATHS: Readonly<Record<EnterpriseNavigationArea, string>> = {
  home: DEMO_SCREEN_PATHS.overview,
  case: DEMO_SCREEN_PATHS.service,
  analysis: '/enterprise/demo/analysis',
  cost: DEMO_SCREEN_PATHS.decision,
  resource: DEMO_SCREEN_PATHS.resource,
  investment: DEMO_SCREEN_PATHS.portfolio,
  evidence: DEMO_SCREEN_PATHS.actuals,
}
