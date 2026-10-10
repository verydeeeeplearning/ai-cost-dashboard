import { enterpriseDecisionWorkSignalRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const POST = enterpriseDecisionWorkSignalRoute('defer')
