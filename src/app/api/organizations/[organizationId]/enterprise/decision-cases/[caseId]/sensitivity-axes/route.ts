import { enterpriseDecisionSensitivityAxesRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterpriseDecisionSensitivityAxesRoute('sensitivityAxesRead')
export const POST = enterpriseDecisionSensitivityAxesRoute('sensitivityAxesPrepare')
