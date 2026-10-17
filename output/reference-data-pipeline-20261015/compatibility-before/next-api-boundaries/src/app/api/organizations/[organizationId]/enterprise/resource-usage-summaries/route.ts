import type { RouteHandler } from '@/infrastructure/http/route'
import { enterpriseDependencies } from '@/infrastructure/http/routes/enterprise-composition'
import { createEnterpriseResourceUsageSummaryRoute } from '@/infrastructure/http/routes/enterprise-resource-usage-summary-api'

export const dynamic = 'force-dynamic'
export const POST: RouteHandler = (request, context) =>
  createEnterpriseResourceUsageSummaryRoute(enterpriseDependencies())(request, context)
