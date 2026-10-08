import {
  enterpriseInvestmentStateRoute,
  enterpriseInvestmentRoute,
} from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const POST = enterpriseInvestmentRoute('portfolioBudget')

export const GET = enterpriseInvestmentStateRoute('portfolioBudgetLinksRead')
