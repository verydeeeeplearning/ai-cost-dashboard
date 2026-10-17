import 'server-only'
import { z } from 'zod'
import { ReadResourceUsageSummary } from '@/application/enterprise/use-cases/read-resource-usage-summary'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseInvestmentApiDependencies } from './enterprise-investments-api'
import { defineMutationRoute } from '../route'

export function createEnterpriseResourceUsageSummaryRoute(
  deps: EnterpriseInvestmentApiDependencies,
) {
  const read = new ReadResourceUsageSummary(deps.unitOfWork)
  return defineMutationRoute(
    {
      method: 'POST',
      route: '/api/organizations/:organizationId/enterprise/resource-usage-summaries',
      schema: z.strictObject({
        dataMode: enterpriseDataModeSchema,
        poolRevisionId: enterpriseUuidSchema,
        usageRevisionIds: z.array(enterpriseUuidSchema).max(1000),
      }),
      idempotencyExempt: true,
      authorizeReplay: async () => {},
      handle: async (context) => {
        const organizationId = enterpriseUuidSchema.safeParse(context.params.organizationId)
        if (!organizationId.success) throw new PlatformError('MALFORMED_REQUEST')
        const result = await read.execute(context, {
          scope: { organizationId: organizationId.data, dataMode: context.body.dataMode },
          poolRevisionId: context.body.poolRevisionId,
          usageRevisionIds: context.body.usageRevisionIds,
        })
        return {
          status: 200,
          body: investmentToJson(result),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
}
