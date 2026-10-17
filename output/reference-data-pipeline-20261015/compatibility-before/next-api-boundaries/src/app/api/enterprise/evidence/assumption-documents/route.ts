import type { RouteHandler } from '@/infrastructure/http/route'
import { enterpriseEvidenceDependencies } from '@/infrastructure/http/routes/enterprise-composition'
import { createEnterpriseAssumptionDocumentRoute } from '@/infrastructure/http/routes/enterprise-assumption-documents-api'

export const dynamic = 'force-dynamic'
export const POST: RouteHandler = (request, context) =>
  createEnterpriseAssumptionDocumentRoute(enterpriseEvidenceDependencies())(request, context)
