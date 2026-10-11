import { enterpriseDecisionReviewRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterpriseDecisionReviewRoute('list')
export const POST = enterpriseDecisionReviewRoute('create')
