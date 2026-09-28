import { z } from 'zod'
import {
  ImportBrowserScenarios,
  type PreparedImport,
} from '@/application/platform/use-cases/imports/import-browser-scenarios'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { PlatformError } from '@/application/platform/platform-errors'
import { type MutationContext, type RouteHandler } from '@/infrastructure/http/route'
import { defineProjectMutationRoute, type ProjectApiDependencies } from './project-api'
import { requireProject } from '@/application/platform/use-cases/projects/project-context'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'

export function createImportApiRoute(d: ProjectApiDependencies): RouteHandler {
  const useCase = new ImportBrowserScenarios({ ...d, writer: new RevisionWriter(d) })
  const schema = z.strictObject({
    items: z
      .array(
        z.strictObject({
          clientId: z.string().min(1).max(100),
          name: z.string(),
          savedAt: z.string().optional(),
          scenario: z.unknown(),
        }),
      )
      .min(1)
      .max(50),
  })
  const projectId = (ctx: MutationContext<unknown, ProjectTransactionalPorts>) => {
    const id = ctx.params.projectId
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    return id
  }
  return defineProjectMutationRoute(
    {
      method: 'POST',
      route: '/api/projects/:projectId/imports',
      schema,
      maxBodyBytes: 2 * 1024 * 1024,
      authorizeReplay: (ctx) => {
        if (!ctx.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        return requireProject(ctx.transaction, ctx, projectId(ctx), 'scenario.import')
      },
      prepare: (ctx) =>
        useCase.prepare(
          { actor: ctx.actor, now: ctx.now, requestId: ctx.requestId },
          projectId(ctx),
          ctx.body,
        ),
      handle: async (ctx) => ({
        status: 200,
        body: await useCase.execute(
          { actor: ctx.actor, now: ctx.now, requestId: ctx.requestId },
          projectId(ctx),
          ctx.body,
          ctx.transaction,
          ctx.prepared as PreparedImport,
        ),
      }),
    },
    d,
  )
}
