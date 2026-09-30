import { exchangeRateRoute } from '@/infrastructure/http/routes/platform-composition'

export const dynamic = 'force-dynamic'
export const GET = exchangeRateRoute('L2')
export const POST = exchangeRateRoute('L3')
