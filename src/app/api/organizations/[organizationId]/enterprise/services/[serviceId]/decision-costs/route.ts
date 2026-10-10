import { enterpriseServiceRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const GET = enterpriseServiceRoute('serviceDecisionCosts')
export const POST = enterpriseServiceRoute('serviceDecisionCostsSave')
