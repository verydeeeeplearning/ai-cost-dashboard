import type { NextRouteHandler } from '@/infrastructure/http/route'
import { enterpriseEvidenceDependencies } from '@/infrastructure/http/routes/enterprise-composition'
import { createEnterpriseAssumptionDocumentRoute } from '@/infrastructure/http/routes/enterprise-assumption-documents-api'

export const dynamic = 'force-dynamic'
export const POST: NextRouteHandler = (request, context) =>
  createEnterpriseAssumptionDocumentRoute(enterpriseEvidenceDependencies())(request, context)
