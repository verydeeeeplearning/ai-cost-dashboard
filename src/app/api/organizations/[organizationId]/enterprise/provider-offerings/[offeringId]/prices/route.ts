import { enterpriseProviderOfferingRoute } from '@/infrastructure/http/routes/enterprise-composition'

export const dynamic = 'force-dynamic'
export const POST = enterpriseProviderOfferingRoute('price')
export const GET = enterpriseProviderOfferingRoute('prices')
