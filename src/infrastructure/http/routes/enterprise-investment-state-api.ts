import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadPortfolioBudgetState } from '@/application/enterprise/use-cases/read-portfolio-budget-state'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute, type RouteHandler, type RouteParams } from '../route'
import type { EnterpriseInvestmentApiDependencies } from './enterprise-investments-api'

export type EnterpriseInvestmentStateApiDependencies = Omit<
  EnterpriseInvestmentApiDependencies,
  'idempotency'
>

const querySchema = z.strictObject({ dataMode: enterpriseDataModeSchema })
function id(params: RouteParams, key: string): string {
  const result = enterpriseUuidSchema.safeParse(params[key])
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
function query(request: Request) {
  const params = new URL(request.url).searchParams
  if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
    throw new PlatformError('MALFORMED_REQUEST')
  const result = querySchema.safeParse(Object.fromEntries(params))
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
/** 기존 mutation URL의 GET만 구성한다. 저장·승인·감사·멱등 실행을 호출하지 않는다. */
export function createEnterpriseInvestmentStateRoutes(
  dependencies: EnterpriseInvestmentStateApiDependencies,
) {
  const reader = new ReadPortfolioBudgetState({
    unitOfWork: dependencies.unitOfWork,
    investments: new EnterpriseInvestments(dependencies),
  })
  const base = '/api/organizations/:organizationId/enterprise/portfolios/:portfolioId'
  const read = (kind: 'currentAuthorization' | 'budgetLinks', segment: string) =>
    defineRoute(
      {
        method: 'GET',
        route: base + '/' + segment,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request)
          const input = {
            scope: {
              organizationId: id(context.params, 'organizationId'),
              dataMode: parsed.dataMode,
            },
            portfolioId: id(context.params, 'portfolioId'),
          }
          const requestContext = {
            actor: await dependencies.currentActor.current(),
            requestId: context.requestId,
            now: dependencies.requestNow?.() ?? new Date(),
          }
          return {
            status: 200,
            body: investmentToJson(await reader[kind](requestContext, input)),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    )
  return {
    portfolioCurrentAuthorization: read('currentAuthorization', 'authorizations'),
    portfolioBudgetLinksRead: read('budgetLinks', 'budget-links'),
  }
}

/** 기존 composition의 의존성 공급 함수를 받아 GET을 독립적으로 연결한다. */
export function bindEnterpriseInvestmentStateRoute(
  dependencies: () => EnterpriseInvestmentStateApiDependencies,
  id: keyof ReturnType<typeof createEnterpriseInvestmentStateRoutes>,
): RouteHandler {
  let routes: ReturnType<typeof createEnterpriseInvestmentStateRoutes> | null = null
  return (request, context) => {
    routes ??= createEnterpriseInvestmentStateRoutes(dependencies())
    return routes[id](request, context)
  }
}
