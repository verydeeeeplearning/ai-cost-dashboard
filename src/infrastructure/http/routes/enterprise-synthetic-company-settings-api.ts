import 'server-only'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  PrepareSyntheticCompanySettings,
  type SyntheticCompanySettingsDependencies,
} from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import { createSyntheticCompanyExecutionProducer } from '@/infrastructure/enterprise/synthetic-company-execution-producer'
import {
  syntheticCompanySelectionSchema,
  syntheticCompanySettingsCodec,
} from '@/infrastructure/persistence/synthetic-company-settings-schema'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, defineRoute, type MutationRouteDependencies } from '../route'

export type SyntheticCompanySettingsApiDependencies = Omit<
  SyntheticCompanySettingsDependencies,
  'codec'
> &
  ObservationDependencies &
  MutationRouteDependencies<ObservationTransactionalPorts>
export function createSyntheticCompanySettingsRoutes(d: SyntheticCompanySettingsApiDependencies) {
  const service = new PrepareSyntheticCompanySettings({
    ...d,
    codec: syntheticCompanySettingsCodec,
  })
  const producer = createSyntheticCompanyExecutionProducer({
    ...d,
    codec: syntheticCompanySettingsCodec,
  })
  const schema = syntheticCompanySelectionSchema.omit({ organizationId: true })
  const pin = (organizationId: unknown, value: unknown) => {
    const org = enterpriseUuidSchema.safeParse(organizationId)
    if (!org.success) throw new PlatformError('MALFORMED_REQUEST')
    const parsed = syntheticCompanySelectionSchema.safeParse({
      ...(value as object),
      organizationId: org.data.toLowerCase(),
    })
    if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
    return parsed.data
  }
  const path = '/api/organizations/:organizationId/enterprise/synthetic-company-settings',
    headers = { 'Cache-Control': 'private, no-store' }
  const context = (c: RequestContext): RequestContext => ({
    actor: c.actor,
    requestId: c.requestId,
    now: c.now,
  })
  return {
    sync: defineMutationRoute(
      {
        method: 'POST',
        route: path + '/sync',
        schema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await producer.authorizeReplay(
            context(c),
            pin(c.params.organizationId, c.body),
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 200,
            headers,
            body: await producer.sync(
              context(c),
              pin(c.params.organizationId, c.body),
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    prepare: defineMutationRoute(
      {
        method: 'POST',
        route: path + '/prepare',
        schema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            context(c),
            pin(c.params.organizationId, c.body),
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers,
            body: await service.prepare(
              context(c),
              pin(c.params.organizationId, c.body),
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    read: defineRoute(
      {
        method: 'GET',
        route: path,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].some((key) => query.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = schema.safeParse(Object.fromEntries(query))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const value = await service.read(
            {
              actor: await d.currentActor.current(),
              requestId: c.requestId,
              now: d.requestNow?.() ?? new Date(),
            },
            pin(c.params.organizationId, parsed.data),
          )
          if (!value) throw new PlatformError('NOT_FOUND')
          return { status: 200, headers, body: value }
        },
      },
      d,
    ),
  }
}
