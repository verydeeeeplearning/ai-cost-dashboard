import { enterpriseAutomaticDecisionWorkflowRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterpriseAutomaticDecisionWorkflowRoute('modelCostsPreview')
