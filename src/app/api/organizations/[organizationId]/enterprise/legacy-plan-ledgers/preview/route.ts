import { enterpriseLegacyPlanLedgerRoute } from '@/infrastructure/http/routes/enterprise-composition'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const POST = enterpriseLegacyPlanLedgerRoute('legacyPlanPreview')
