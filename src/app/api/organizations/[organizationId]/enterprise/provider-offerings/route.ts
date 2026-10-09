import { enterpriseProviderOfferingRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const POST = enterpriseProviderOfferingRoute('create')
export const GET = enterpriseProviderOfferingRoute('list')
