import { enterpriseDecisionAnalysisJobRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const POST = enterpriseDecisionAnalysisJobRoute('analysisJobsCancel')
