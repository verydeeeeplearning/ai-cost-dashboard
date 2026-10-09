import { enterpriseBillingProductionRoute } from '@/infrastructure/http/routes/enterprise-composition'
export const runtime = 'nodejs'
export const POST = enterpriseBillingProductionRoute('billingLedgerMaterialize')
