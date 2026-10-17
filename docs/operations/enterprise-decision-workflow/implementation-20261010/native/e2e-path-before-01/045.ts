import config from './enterprise-ui-j01-playwright.config'
const billingConfig = {
  ...config,
  testMatch: ['billing-scope.spec.ts', 'billing-measurement-regression.spec.ts'],
}
export default billingConfig
