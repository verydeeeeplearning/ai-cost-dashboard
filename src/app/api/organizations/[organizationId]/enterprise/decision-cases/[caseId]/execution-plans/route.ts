import { enterpriseDecisionExecutionRoute } from '@/infrastructure/http/routes/enterprise-composition'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterpriseDecisionExecutionRoute('list')
export const POST = enterpriseDecisionExecutionRoute('create')
