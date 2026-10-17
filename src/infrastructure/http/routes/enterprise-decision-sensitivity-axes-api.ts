import 'server-only'
import { z } from 'zod'
import type { RequestContext } from '@/application/platform/request-context'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { DecisionAxisProfileReader } from '@/application/enterprise/ports/decision-axis-policy'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  ManageDecisionSensitivityAxes,
  type DecisionSensitivityAxesDependencies,
} from '@/application/enterprise/use-cases/manage-decision-sensitivity-axes'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { decisionAxisPolicyCodec } from '@/infrastructure/persistence/decision-axis-policy-schema'
import { createSyntheticDecisionAxisProfileV1 } from '@/infrastructure/enterprise/synthetic-decision-axis-profile-v1'
import { defineMutationRoute, defineRoute, type MutationRouteDependencies } from '../route'

export type DecisionSensitivityAxesApiDependencies = Omit<
  DecisionSensitivityAxesDependencies,
  'codec' | 'profile'
> &
  MutationRouteDependencies<ObservationTransactionalPorts> & {
    readonly referenceData: ReferenceDataRepository
    readonly profile?: DecisionAxisProfileReader
  }
const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase())
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const readSchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  evaluationRunId: uuid,
  evaluationFingerprint: hash,
})
const prepareSchema = readSchema.extend({ caseRevisionId: uuid, modelSourceManifestHash: hash })
export function createDecisionSensitivityAxesService(d: DecisionSensitivityAxesApiDependencies) {
  return new ManageDecisionSensitivityAxes({
    ...d,
    codec: decisionAxisPolicyCodec,
    profile: d.profile ?? createSyntheticDecisionAxisProfileV1(d.referenceData),
  })
}
export function createDecisionSensitivityAxesRoutes(d: DecisionSensitivityAxesApiDependencies) {
  const service = createDecisionSensitivityAxesService(d)
  const id = (raw: unknown) => {
    const parsed = uuid.safeParse(raw)
    if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
    return parsed.data
  }
  const context = (c: RequestContext): RequestContext => ({
    actor: c.actor,
    requestId: c.requestId,
    now: c.now,
  })
  const path =
      '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/sensitivity-axes',
    headers = { 'Cache-Control': 'private, no-store' }
  return {
    sensitivityAxesRead: defineRoute(
      {
        method: 'GET',
        route: path,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].some((k) => query.getAll(k).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = readSchema.safeParse(Object.fromEntries(query))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            headers,
            body: await service.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                organizationId: id(c.params.organizationId),
                caseId: id(c.params.caseId),
                ...parsed.data,
              },
            ),
          }
        },
      },
      d,
    ),
    sensitivityAxesPrepare: defineMutationRoute(
      {
        method: 'POST',
        route: path,
        schema: prepareSchema,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            context(c),
            { organizationId: id(c.params.organizationId), caseId: id(c.params.caseId), ...c.body },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 200,
            headers,
            body: await service.prepare(
              context(c),
              {
                organizationId: id(c.params.organizationId),
                caseId: id(c.params.caseId),
                ...c.body,
              },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
