import { enterpriseDecisionAnalysisJobRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const POST = enterpriseDecisionAnalysisJobRoute('analysisModelFix')
export const GET = enterpriseDecisionAnalysisJobRoute('analysisModelOptions')
