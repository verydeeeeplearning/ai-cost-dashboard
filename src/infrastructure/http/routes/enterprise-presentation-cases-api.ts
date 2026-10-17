import 'server-only'
import { z } from 'zod'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ReadPresentationCases } from '@/application/enterprise/use-cases/read-presentation-cases'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute, type RouteDependencies } from '../route'

const querySchema = z.strictObject({
  dataMode: z.literal('demo'),
  sessionId: enterpriseUuidSchema,
  datasetVersion: z
    .string()
    .regex(/^enterprise-presentation\/[a-z0-9][a-z0-9-]{0,79}$/)
    .optional(),
  query: z.string().max(200).optional(),
  family: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']).optional(),
  departmentKey: z.string().min(1).max(40).optional(),
  state: z.string().min(1).max(80).optional(),
  period: z.enum(['all', 'planning', 'observation']).optional(),
  page: z
    .string()
    .regex(/^[1-9][0-9]{0,5}$/)
    .transform(Number)
    .optional(),
  limit: z
    .string()
    .regex(/^[1-9][0-9]?$/)
    .transform(Number)
    .pipe(z.number().max(50))
    .optional(),
})

export function createPresentationCasesRoute(
  deps: RouteDependencies & {
    readonly currentActor: CurrentActorPort
    readonly presentationCases: Pick<ReadPresentationCases, 'execute'>
    readonly requestNow?: () => Date
  },
) {
  return defineRoute(
    {
      method: 'GET',
      route: '/api/organizations/:organizationId/enterprise/views/presentation-cases',
      requires: ['database', 'auth'],
      handle: async (context) => {
        const search = new URL(context.request.url).searchParams
        if ([...search.keys()].some((key) => search.getAll(key).length !== 1))
          throw new PlatformError('MALFORMED_REQUEST')
        const params = z
          .strictObject({ organizationId: enterpriseUuidSchema })
          .safeParse(context.params)
        const query = querySchema.safeParse(Object.fromEntries(search))
        if (!params.success || !query.success) throw new PlatformError('MALFORMED_REQUEST')
        return {
          status: 200,
          headers: { 'Cache-Control': 'private, no-store' },
          body: await deps.presentationCases.execute(
            {
              actor: await deps.currentActor.current(),
              requestId: context.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            { organizationId: params.data.organizationId.toLowerCase(), ...query.data },
          ),
        }
      },
    },
    deps,
  )
}
