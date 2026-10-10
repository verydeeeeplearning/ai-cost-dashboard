import { enterpriseDecisionAnalysisJobRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const GET = enterpriseDecisionAnalysisJobRoute('analysisJobsStatus')
export const POST = enterpriseDecisionAnalysisJobRoute('analysisJobsEnqueue')
