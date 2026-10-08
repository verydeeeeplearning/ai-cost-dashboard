import { bindEnterpriseInvestmentStateRoute } from '@/infrastructure/http/routes/enterprise-investment-state-api'
import {
  enterpriseDependencies,
  enterpriseInvestmentRoute,
} from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const POST = enterpriseInvestmentRoute('portfolioAuthorize')

export const GET = bindEnterpriseInvestmentStateRoute(
  enterpriseDependencies,
  'portfolioCurrentAuthorization',
)
