import { z } from 'zod'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Hasher } from '@/application/ports/hasher'
import type { DocumentExporter, ResultExporter } from '@/application/ports/result-exporter'
import type { SaveResultDto } from '@/application/platform/dtos/projects'
import type { ScenarioInputParser } from '@/application/platform/ports/scenario-input-parser'
import type { HardwareSources } from '@/application/scenario/hardware-references'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import {
  requireProject,
  withProjectTransaction,
} from '@/application/platform/use-cases/projects/project-context'
import { requireScenario } from '@/application/platform/use-cases/scenarios/scenario-context'
import { requireRevision } from '@/application/platform/use-cases/calculations/calculation-context'
import type { RequestContext } from '@/application/platform/request-context'
import { RevisionWriter } from '@/application/platform/revision-writer'
import type { CalculateRevisionDependencies } from '@/application/platform/calculation/calculate-revision'
import { ListProjects } from '@/application/platform/use-cases/projects/list-projects'
import { CreateProject } from '@/application/platform/use-cases/projects/create-project'
import { GetProject } from '@/application/platform/use-cases/projects/get-project'
import { UpdateProject } from '@/application/platform/use-cases/projects/update-project'
import { ArchiveProject } from '@/application/platform/use-cases/projects/archive-project'
import { RestoreProject } from '@/application/platform/use-cases/projects/restore-project'
import { ListScenarios } from '@/application/platform/use-cases/scenarios/list-scenarios'
import { CreateScenario } from '@/application/platform/use-cases/scenarios/create-scenario'
import { GetScenario } from '@/application/platform/use-cases/scenarios/get-scenario'
import { RenameScenario } from '@/application/platform/use-cases/scenarios/rename-scenario'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { ListRevisions } from '@/application/platform/use-cases/scenarios/list-revisions'
import { GetRevision } from '@/application/platform/use-cases/scenarios/get-revision'
import { ForkScenario } from '@/application/platform/use-cases/scenarios/fork-scenario'
import { ForkWithNewPrices } from '@/application/platform/use-cases/scenarios/fork-with-new-prices'
import { ArchiveScenario } from '@/application/platform/use-cases/scenarios/archive-scenario'
import { RestoreScenario } from '@/application/platform/use-cases/scenarios/restore-scenario'
import { RunCalculation } from '@/application/platform/use-cases/calculations/run-calculation'
import { GetCalculationRun } from '@/application/platform/use-cases/calculations/get-calculation-run'
import { GetStoredReport } from '@/application/platform/use-cases/calculations/get-stored-report'
import { ExportStoredRun } from '@/application/platform/use-cases/calculations/export-stored-run'
import { ListCalculationFailures } from '@/application/platform/use-cases/calculations/list-calculation-failures'
import { CreateStoredComparison } from '@/application/platform/use-cases/comparisons/create-stored-comparison'
import { GetPriceUpdates } from '@/application/platform/use-cases/comparisons/get-price-updates'
import {
  GetStoredComparison,
  ListStoredComparisons,
} from '@/application/platform/use-cases/comparisons/read-stored-comparisons'
import {
  defineRoute,
  defineMutationRoute,
  type RouteContext,
  type RouteHandler,
  type RouteResult,
  type MutationContext,
  type MutationRouteDependencies,
  type MutationRouteDefinition,
} from '@/infrastructure/http/route'
import {
  projectSchemas as schemas,
  projectQuerySchemas as queries,
} from '@/infrastructure/http/schemas/project-schemas'

export type ProjectApiRouteId =
  | 'D1'
  | 'D2'
  | 'D3'
  | 'D4'
  | 'D5'
  | 'D6'
  | 'D7'
  | 'D8'
  | 'D9'
  | 'D10'
  | 'D11'
  | 'D12'
  | 'D13'
  | 'D14'
  | 'D15'
  | 'D16'
  | 'D17'
  | 'E1'
  | 'E2'
  | 'E3'
  | 'E4'
  | 'E5'
  | 'J1'
  | 'J2'
  | 'J3'
  | 'J4'
/** 하드웨어 대안의 벤치마크 저장소(benchmarks, candidates)는 형식 4 개정본을 저장하고, 계산할 때 필요하다. */
export interface ProjectApiDependencies
  extends MutationRouteDependencies<ProjectTransactionalPorts>, HardwareSources {
  readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly parser: ScenarioInputParser
  readonly timer: CalculateRevisionDependencies['timer']
  readonly commitSha?: string | null
  readonly csv: ResultExporter
  readonly json: DocumentExporter
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 저장 응답의 재전송도 사용자 삭제와 현재 대상 권한을 확인한다. */
export function defineProjectMutationRoute<T>(
  definition: MutationRouteDefinition<T, ProjectTransactionalPorts>,
  dependencies: MutationRouteDependencies<ProjectTransactionalPorts> & {
    readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
  },
): RouteHandler {
  return defineMutationRoute(
    {
      ...definition,
      authorizeReplay: (ctx) =>
        withProjectTransaction(dependencies.unitOfWork, ctx.transaction, ctx, true, () =>
          definition.authorizeReplay(ctx),
        ),
    },
    dependencies,
  )
}

/** D1~D17와 E1~E5의 경로를 유스케이스에 연결한다. */
export function createProjectApiRoutes(
  dependencies: ProjectApiDependencies,
): Readonly<Record<ProjectApiRouteId, RouteHandler>> {
  const uow = dependencies.unitOfWork
  const writer = new RevisionWriter(dependencies)
  const listProjects = new ListProjects(uow),
    createProject = new CreateProject({ unitOfWork: uow, ids: dependencies.ids }),
    getProject = new GetProject(uow),
    updateProject = new UpdateProject(uow),
    archiveProject = new ArchiveProject(uow),
    restoreProject = new RestoreProject(uow)
  const listScenarios = new ListScenarios(uow),
    createScenario = new CreateScenario({ unitOfWork: uow, ids: dependencies.ids, writer }),
    getScenario = new GetScenario(uow),
    renameScenario = new RenameScenario(uow),
    saveRevision = new SaveRevision({ unitOfWork: uow, writer }),
    listRevisions = new ListRevisions(uow),
    getRevision = new GetRevision(uow),
    fork = new ForkScenario({ unitOfWork: uow, ids: dependencies.ids, writer }),
    forkWithNewPrices = new ForkWithNewPrices({ ...dependencies, unitOfWork: uow, writer }),
    archiveScenario = new ArchiveScenario(uow),
    restoreScenario = new RestoreScenario(uow)
  const calculate = new RunCalculation(dependencies),
    getRun = new GetCalculationRun(uow),
    getReport = new GetStoredReport(uow),
    exportRun = new ExportStoredRun({
      unitOfWork: uow,
      csv: dependencies.csv,
      json: dependencies.json,
    }),
    failures = new ListCalculationFailures(uow)
  const createComparison = new CreateStoredComparison({
      unitOfWork: uow,
      ids: dependencies.ids,
      hasher: dependencies.hasher,
    }),
    getComparison = new GetStoredComparison(uow),
    listComparisons = new ListStoredComparisons(uow),
    priceUpdates = new GetPriceUpdates(uow)

  const get = (
    route: string,
    work: (context: RequestContext, route: RouteContext) => Promise<RouteResult>,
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
  const mutate = <T>(definition: MutationRouteDefinition<T, ProjectTransactionalPorts>) =>
    defineProjectMutationRoute(definition, dependencies)
  const saveResponse = async (
    ctx: MutationContext<unknown, ProjectTransactionalPorts>,
    saved: SaveResultDto,
  ) => {
    const organizationIds =
      ctx.actor.kind === 'user' ? ctx.actor.memberships.map((item) => item.organizationId) : []
    const run = await txOf(ctx).runs.findInOrganizations(saved.run.id, organizationIds)
    return {
      status: saved.unchanged ? 200 : 201,
      body: saved,
      headers: { 'Server-Timing': `calc;dur=${run?.durationMs ?? 0}` },
    }
  }

  return {
    D1: get('/api/projects', async (context, ctx) => ({
      status: 200,
      body: await listProjects.execute(context, query(ctx, queries.projects)),
    })),
    D2: mutate({
      method: 'POST',
      route: '/api/projects',
      schema: schemas.createProject,
      authorizeReplay: (ctx) =>
        requireOrganization(txOf(ctx), ctx, ctx.body.organizationId, 'project.create'),
      handle: async (ctx) => ({
        status: 201,
        body: await createProject.execute(requestContext(ctx), ctx.body, txOf(ctx)),
      }),
    }),
    D3: get('/api/projects/:projectId', async (context, ctx) => ({
      status: 200,
      body: await getProject.execute(context, param(ctx, 'projectId')),
    })),
    D4: mutate({
      method: 'PATCH',
      route: '/api/projects/:projectId',
      schema: schemas.updateProject,
      authorizeReplay: (ctx) =>
        requireProject(txOf(ctx), ctx, param(ctx, 'projectId'), 'project.update'),
      handle: async (ctx) => ({
        status: 200,
        body: await updateProject.execute(
          requestContext(ctx),
          param(ctx, 'projectId'),
          ctx.body,
          txOf(ctx),
        ),
      }),
    }),
    D5: mutate({
      method: 'POST',
      route: '/api/projects/:projectId/archive',
      schema: schemas.archive,
      authorizeReplay: (ctx) =>
        requireProject(txOf(ctx), ctx, param(ctx, 'projectId'), 'project.archive'),
      handle: async (ctx) => ({
        status: 200,
        body: await archiveProject.execute(
          requestContext(ctx),
          param(ctx, 'projectId'),
          ctx.body.reason,
          txOf(ctx),
        ),
      }),
    }),
    D6: mutate({
      method: 'POST',
      route: '/api/projects/:projectId/restore',
      schema: schemas.empty,
      authorizeReplay: (ctx) =>
        requireProject(txOf(ctx), ctx, param(ctx, 'projectId'), 'project.unarchive'),
      handle: async (ctx) => ({
        status: 200,
        body: await restoreProject.execute(requestContext(ctx), param(ctx, 'projectId'), txOf(ctx)),
      }),
    }),
    D7: get('/api/projects/:projectId/scenarios', async (context, ctx) => ({
      status: 200,
      body: await listScenarios.execute(
        context,
        param(ctx, 'projectId'),
        query(ctx, queries.scenarios),
      ),
    })),
    D8: mutate({
      method: 'POST',
      route: '/api/projects/:projectId/scenarios',
      schema: schemas.createScenario,
      authorizeReplay: (ctx) =>
        requireProject(txOf(ctx), ctx, param(ctx, 'projectId'), 'scenario.create'),
      handle: async (ctx) =>
        saveResponse(
          ctx,
          await createScenario.execute(
            requestContext(ctx),
            param(ctx, 'projectId'),
            ctx.body,
            txOf(ctx),
          ),
        ),
    }),
    D9: get('/api/scenarios/:scenarioId', async (context, ctx) => ({
      status: 200,
      body: await getScenario.execute(context, param(ctx, 'scenarioId')),
    })),
    D10: mutate({
      method: 'PATCH',
      route: '/api/scenarios/:scenarioId',
      schema: schemas.renameScenario,
      authorizeReplay: (ctx) =>
        requireScenario(txOf(ctx), ctx, param(ctx, 'scenarioId'), 'scenario.rename'),
      handle: async (ctx) => ({
        status: 200,
        body: await renameScenario.execute(
          requestContext(ctx),
          param(ctx, 'scenarioId'),
          ctx.body.name,
          txOf(ctx),
        ),
      }),
    }),
    D11: mutate({
      method: 'POST',
      route: '/api/scenarios/:scenarioId/revisions',
      schema: schemas.saveRevision,
      authorizeReplay: (ctx) =>
        requireScenario(txOf(ctx), ctx, param(ctx, 'scenarioId'), 'scenario.revise'),
      handle: async (ctx) =>
        saveResponse(
          ctx,
          await saveRevision.execute(
            requestContext(ctx),
            param(ctx, 'scenarioId'),
            ctx.body,
            txOf(ctx),
          ),
        ),
    }),
    D12: get('/api/scenarios/:scenarioId/revisions', async (context, ctx) => ({
      status: 200,
      body: await listRevisions.execute(
        context,
        param(ctx, 'scenarioId'),
        query(ctx, queries.page),
      ),
    })),
    D13: get('/api/scenarios/:scenarioId/revisions/:revisionId', async (context, ctx) => {
      const scenarioId = param(ctx, 'scenarioId')
      const revision = await getRevision.execute(context, param(ctx, 'revisionId'))
      if (revision.scenarioId !== scenarioId) throw new PlatformError('NOT_FOUND')
      return { status: 200, body: revision }
    }),
    D14: get('/api/scenario-revisions/:revisionId', async (context, ctx) => ({
      status: 200,
      body: await getRevision.execute(context, param(ctx, 'revisionId')),
    })),
    D15: mutate({
      method: 'POST',
      route: '/api/scenarios/:scenarioId/fork',
      schema: schemas.fork,
      authorizeReplay: async (ctx) => {
        const source = await requireRevision(
          txOf(ctx),
          ctx,
          ctx.body.sourceRevisionId,
          'revision.read',
        )
        if (source.scenario.id !== param(ctx, 'scenarioId')) throw new PlatformError('NOT_FOUND')
        const targetId = ctx.body.targetProjectId ?? source.project.id
        if (
          !(await txOf(ctx).projects.findInOrganizations(targetId, [source.project.organizationId]))
        )
          throw new PlatformError('NOT_FOUND')
        await requireProject(txOf(ctx), ctx, targetId, 'scenario.clone')
      },
      handle: async (ctx) => {
        const id = param(ctx, 'scenarioId')
        const orgIds =
          ctx.actor.kind === 'user' ? ctx.actor.memberships.map((item) => item.organizationId) : []
        const source = await txOf(ctx).revisions.findInOrganizations(
          ctx.body.sourceRevisionId,
          orgIds,
        )
        if (source === null || source.scenarioId !== id) throw new PlatformError('NOT_FOUND')
        if (ctx.body.comparisonInput !== undefined)
          return saveResponse(ctx, await fork.execute(requestContext(ctx), ctx.body, txOf(ctx)))
        if (ctx.body.purpose !== 'price_refresh') {
          if (ctx.body.contractReleaseId !== undefined)
            throw new PlatformError('VALIDATION_FAILED', '계약 가격은 가격 갱신 복제에만 지정한다.')
          return saveResponse(ctx, await fork.execute(requestContext(ctx), ctx.body, txOf(ctx)))
        }
        // 가격 갱신 복제는 새 가격 실행과 비교 기준 실행의 변경 종류를 함께 반환한다(UC24).
        const { referenceReleaseId, contractReleaseId, targetProjectId } = ctx.body
        if (referenceReleaseId === undefined)
          throw new PlatformError('VALIDATION_FAILED', '가격 갱신에는 새 공개 버전이 필요하다.')
        return saveResponse(
          ctx,
          await forkWithNewPrices.execute(
            requestContext(ctx),
            {
              sourceRevisionId: ctx.body.sourceRevisionId,
              name: ctx.body.name,
              publicReleaseId: referenceReleaseId,
              contractReleaseId: contractReleaseId ?? null,
              ...(targetProjectId === undefined ? {} : { targetProjectId }),
            },
            txOf(ctx),
          ),
        )
      },
    }),
    D16: mutate({
      method: 'POST',
      route: '/api/scenarios/:scenarioId/archive',
      schema: schemas.archive,
      authorizeReplay: (ctx) =>
        requireScenario(txOf(ctx), ctx, param(ctx, 'scenarioId'), 'scenario.archive'),
      handle: async (ctx) => ({
        status: 200,
        body: await archiveScenario.execute(
          requestContext(ctx),
          param(ctx, 'scenarioId'),
          ctx.body.reason,
          txOf(ctx),
        ),
      }),
    }),
    D17: mutate({
      method: 'POST',
      route: '/api/scenarios/:scenarioId/restore',
      schema: schemas.empty,
      authorizeReplay: (ctx) =>
        requireScenario(txOf(ctx), ctx, param(ctx, 'scenarioId'), 'scenario.unarchive'),
      handle: async (ctx) => ({
        status: 200,
        body: await restoreScenario.execute(
          requestContext(ctx),
          param(ctx, 'scenarioId'),
          txOf(ctx),
        ),
      }),
    }),
    E1: mutate({
      method: 'POST',
      route: '/api/calculations',
      schema: schemas.calculate,
      authorizeReplay: (ctx) =>
        requireRevision(txOf(ctx), ctx, ctx.body.scenarioRevisionId, 'calculation.run'),
      handle: async (ctx) => {
        const result = await calculate.execute(requestContext(ctx), ctx.body, txOf(ctx))
        return {
          status: result.reused ? 200 : 201,
          body: result.run,
          headers: { 'Server-Timing': `calc;dur=${result.run.durationMs}` },
        }
      },
    }),
    E2: get('/api/calculations/:runId', async (context, ctx) => ({
      status: 200,
      body: await getRun.execute(context, param(ctx, 'runId')),
    })),
    E3: get('/api/calculations/:runId/report', async (context, ctx) => ({
      status: 200,
      body: await getReport.execute(context, param(ctx, 'runId')),
    })),
    E4: get('/api/calculations/:runId/export', async (context, ctx) => {
      const file = await exportRun.execute(
        context,
        param(ctx, 'runId'),
        query(ctx, queries.export).format,
      )
      return {
        status: 200,
        body: null,
        content: file.content,
        headers: {
          'Content-Type': file.mimeType,
          'Content-Disposition': `attachment; filename="${file.fileName}"`,
        },
      }
    }),
    E5: get('/api/organizations/:organizationId/calculation-failures', async (context, ctx) => ({
      status: 200,
      body: await failures.execute(context, param(ctx, 'organizationId'), query(ctx, queries.page)),
    })),
    J1: mutate({
      method: 'POST',
      route: '/api/comparisons',
      schema: schemas.createComparison,
      authorizeReplay: async (ctx) => {
        await requireProject(txOf(ctx), ctx, ctx.body.projectId, 'comparison.create')
      },
      handle: async (ctx) => ({
        status: 201,
        body: await createComparison.execute(requestContext(ctx), ctx.body, txOf(ctx)),
      }),
    }),
    J2: get('/api/comparisons/:comparisonId', async (context, ctx) => ({
      status: 200,
      body: await getComparison.execute(context, param(ctx, 'comparisonId')),
    })),
    J3: get('/api/projects/:projectId/comparisons', async (context, ctx) => ({
      status: 200,
      body: await listComparisons.execute(
        context,
        param(ctx, 'projectId'),
        query(ctx, queries.comparisons),
      ),
    })),
    J4: get('/api/projects/:projectId/price-updates', async (context, ctx) => ({
      status: 200,
      body: await priceUpdates.execute(context, param(ctx, 'projectId')),
    })),
  }
}

function param(ctx: RouteContext, name: string): string {
  const value = ctx.params[name]
  if (typeof value !== 'string' || !UUID.test(value)) throw new PlatformError('MALFORMED_REQUEST')
  return value
}
function query<T>(ctx: RouteContext, schema: z.ZodType<T>): T {
  const result = schema.safeParse(Object.fromEntries(new URL(ctx.request.url).searchParams))
  if (!result.success)
    throw new PlatformError('VALIDATION_FAILED', undefined, {
      fieldErrors: result.error.issues.map((item) => ({
        path: item.path.join('.'),
        code: item.code,
        message: item.message,
      })),
    })
  return result.data
}
function requestContext<T>(ctx: MutationContext<T, ProjectTransactionalPorts>): RequestContext {
  return { actor: ctx.actor, now: ctx.now, requestId: ctx.requestId }
}
function txOf(ctx: MutationContext<unknown, ProjectTransactionalPorts>): ProjectTransactionalPorts {
  if (ctx.transaction === null) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}
