import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { ListBudgetBaselines } from '@/application/platform/use-cases/budgets/list-budget-baselines'
import { ApproveBudgetBaseline } from '@/application/platform/use-cases/budgets/approve-budget-baseline'
import { WithdrawBudgetBaseline } from '@/application/platform/use-cases/budgets/withdraw-budget-baseline'
import { CompareForecast } from '@/application/platform/use-cases/budgets/compare-forecast'
import { requireProject } from '@/application/platform/use-cases/projects/project-context'
import { requireBaseline } from '@/application/platform/use-cases/budgets/budget-context'
import { requireRevision } from '@/application/platform/use-cases/calculations/calculation-context'
import { CreateOptimizationExperiment } from '@/application/platform/use-cases/budgets/create-optimization-experiment'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import {
  defineRoute,
  type RouteContext,
  type RouteHandler,
  type RouteResult,
  type MutationContext,
} from '@/infrastructure/http/route'
import { budgetSchemas as schemas } from '@/infrastructure/http/schemas/budget-schemas'
import { defineProjectMutationRoute, type ProjectApiDependencies } from './project-api'

export type BudgetApiRouteId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5'
export type BudgetApiDependencies = Omit<ProjectApiDependencies, 'csv' | 'json'>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createBudgetApiRoutes(
  dependencies: BudgetApiDependencies,
): Readonly<Record<BudgetApiRouteId, RouteHandler>> {
  const list = new ListBudgetBaselines(dependencies.unitOfWork)
  const approve = new ApproveBudgetBaseline(dependencies)
  const withdraw = new WithdrawBudgetBaseline(dependencies.unitOfWork)
  const compare = new CompareForecast(dependencies.unitOfWork)
  const experiment = new CreateOptimizationExperiment({
    ...dependencies,
    writer: new RevisionWriter(dependencies),
  })
  const get = (
    route: string,
    work: (context: RequestContext, routeContext: RouteContext) => Promise<RouteResult>,
  ) =>
    defineRoute(
      {
        method: 'GET',
        route,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await dependencies.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
          ctx.annotate({ actorId: actor.userId })
          return work(
            { actor, requestId: ctx.requestId, now: dependencies.requestNow?.() ?? new Date() },
            ctx,
          )
        },
      },
      dependencies,
    )
  return {
    F1: get('/api/projects/:projectId/budget-baselines', async (context, ctx) => ({
      status: 200,
      body: await list.execute(context, param(ctx, 'projectId')),
    })),
    F2: defineProjectMutationRoute(
      {
        method: 'POST',
        route: '/api/projects/:projectId/budget-baselines',
        schema: schemas.approve,
        authorizeReplay: (ctx) =>
          requireProject(txOf(ctx), ctx, param(ctx, 'projectId'), 'budget.approve'),
        handle: async (ctx) => ({
          status: 201,
          body: await approve.execute(
            requestContext(ctx),
            param(ctx, 'projectId'),
            ctx.body,
            txOf(ctx),
          ),
        }),
      },
      dependencies,
    ),
    F3: defineProjectMutationRoute(
      {
        method: 'POST',
        route: '/api/budget-baselines/:baselineId/withdraw',
        schema: schemas.withdraw,
        authorizeReplay: (ctx) =>
          requireBaseline(txOf(ctx), ctx, param(ctx, 'baselineId'), 'budget.withdraw'),
        handle: async (ctx) => ({
          status: 200,
          body: await withdraw.execute(
            requestContext(ctx),
            param(ctx, 'baselineId'),
            ctx.body.reason,
            txOf(ctx),
          ),
        }),
      },
      dependencies,
    ),
    F4: get('/api/budget-baselines/:baselineId/comparison', async (context, ctx) => {
      const query = schemas.comparison.safeParse(
        Object.fromEntries(new URL(ctx.request.url).searchParams),
      )
      if (!query.success) throw new PlatformError('VALIDATION_FAILED')
      return {
        status: 200,
        body: await compare.execute(context, param(ctx, 'baselineId'), query.data.runId),
      }
    }),
    F5: defineProjectMutationRoute(
      {
        method: 'POST',
        route: '/api/optimization-experiments',
        schema: schemas.experiment,
        authorizeReplay: (ctx) =>
          requireRevision(txOf(ctx), ctx, ctx.body.baseRevisionId, 'scenario.clone'),
        handle: async (ctx) => ({
          status: 201,
          body: await experiment.execute(requestContext(ctx), ctx.body, txOf(ctx)),
        }),
      },
      dependencies,
    ),
  }
}
function param(ctx: RouteContext, name: string): string {
  const value = ctx.params[name]
  if (typeof value !== 'string' || !UUID.test(value)) throw new PlatformError('MALFORMED_REQUEST')
  return value
}
function requestContext<T>(ctx: MutationContext<T, ProjectTransactionalPorts>): RequestContext {
  return { actor: ctx.actor, now: ctx.now, requestId: ctx.requestId }
}
function txOf(ctx: MutationContext<unknown, ProjectTransactionalPorts>): ProjectTransactionalPorts {
  if (ctx.transaction === null) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}
