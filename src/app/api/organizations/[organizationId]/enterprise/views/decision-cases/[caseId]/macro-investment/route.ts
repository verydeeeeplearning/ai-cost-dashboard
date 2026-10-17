import { enterprisePublicMacroRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterprisePublicMacroRoute('preview')
