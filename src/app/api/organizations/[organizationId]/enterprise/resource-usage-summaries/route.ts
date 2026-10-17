import type { NextRouteHandler } from '@/infrastructure/http/route'
import { enterpriseDependencies } from '@/infrastructure/http/routes/enterprise-composition'
import { createEnterpriseResourceUsageSummaryRoute } from '@/infrastructure/http/routes/enterprise-resource-usage-summary-api'

export const dynamic = 'force-dynamic'
export const POST: NextRouteHandler = (request, context) =>
  createEnterpriseResourceUsageSummaryRoute(enterpriseDependencies())(request, context)
