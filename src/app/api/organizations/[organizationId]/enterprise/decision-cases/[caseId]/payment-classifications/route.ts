import { enterprisePaymentClassificationRoute } from '@/infrastructure/http/routes/enterprise-composition'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterprisePaymentClassificationRoute('list')
export const POST = enterprisePaymentClassificationRoute('create')
