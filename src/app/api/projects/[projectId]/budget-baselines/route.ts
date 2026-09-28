import { budgetRoute } from '@/infrastructure/http/routes/platform-composition'

export const runtime = 'nodejs'
export const GET = budgetRoute('F1')
export const POST = budgetRoute('F2')
