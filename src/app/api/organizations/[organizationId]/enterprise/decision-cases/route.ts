import { enterpriseDecisionRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const GET = enterpriseDecisionRoute('casesList')
export const POST = enterpriseDecisionRoute('casesCreate')
