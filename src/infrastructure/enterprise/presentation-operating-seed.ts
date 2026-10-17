import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OperatingRecordKind } from '@/domain/enterprise/operating-revisions'
import {
  createEnterpriseOperationsRoutes,
  type EnterpriseOperationsApiDependencies,
} from '@/infrastructure/http/routes/enterprise-operations-api'
import {
  operatingIdentitySchema,
  operatingRecordSchema,
} from '@/infrastructure/persistence/enterprise-operating-schema'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationOperatingFields } from './presentation-operating-inputs'
import { createPresentationSeedCommands } from './presentation-seed-commands'

const viewSchema = z.strictObject({
  identity: operatingIdentitySchema,
  revision: operatingRecordSchema,
  summary: z.unknown(),
})
type View = z.infer<typeof viewSchema>

export async function seedPresentationOperatingCases(
  deps: EnterpriseOperationsApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
  },
) {
  if (!deps.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const services = new Map(input.services.map((row) => [row.key, row]))
  if (
    input.services.length !== 12 ||
    services.size !== 12 ||
    new Set(input.services.map((row) => row.entityId)).size !== 12
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const context = {
    actor: await deps.currentActor.current(),
    requestId: deps.requestId(),
    now: deps.requestNow?.() ?? new Date(),
  }
  await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    for (const row of dataset.services) {
      const pin = services.get(row.key)
      if (!pin) throw new PlatformError('NOT_FOUND')
      const identity = await tx.services.getById(scope, pin.entityId)
      const revision = await tx.services.getRevision(scope, pin.revisionId)
      if (
        !identity ||
        identity.archivedAt !== null ||
        !revision ||
        revision.entityId !== pin.entityId ||
        revision.name !== row.name
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  })
  const routes = createEnterpriseOperationsRoutes(deps)
  const base = `/api/organizations/${scope.organizationId}/enterprise`
  const params = { organizationId: scope.organizationId }
  const parse = (
    raw: unknown,
    kind: OperatingRecordKind,
    service: PresentationSeedReceipt['services'][number],
  ): View => {
    const value = viewSchema.parse(raw)
    if (
      value.revision.kind !== kind ||
      value.identity.kind !== kind ||
      value.revision.organizationId !== scope.organizationId ||
      value.revision.dataMode !== 'demo' ||
      value.identity.organizationId !== scope.organizationId ||
      value.identity.dataMode !== 'demo' ||
      value.identity.serviceId !== service.entityId ||
      value.revision.serviceId !== service.entityId ||
      value.revision.serviceRevisionId !== service.revisionId ||
      value.identity.id !== value.revision.entityId ||
      value.identity.currentRevisionId !== value.revision.id
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  const prepared = []
  for (const definition of dataset.cases.filter((row) => row.family === 'B')) {
    const service = services.get(definition.serviceKey)!
    const make = async (variant: 'baseline' | 'alternative' = 'alternative') => {
      const fields = createPresentationOperatingFields(
        {
          ...scope,
          sessionId: input.sessionId,
          datasetVersion: dataset.version,
          catalogKey: definition.key,
          serviceId: service.entityId,
        },
        service.revisionId,
        variant,
      )
      const { kind, ...modelFields } = fields.model
      void kind
      const key = `${definition.key}:${variant}`
      const model = parse(
        await commands.send(
          routes.modelCreate,
          `${base}/operating-models`,
          params,
          { dataMode: 'demo', fields: modelFields },
          'operating-model',
          key,
        ),
        'operating_model',
        service,
      )
      const demand = parse(
        await commands.send(
          routes.demandCreate,
          `${base}/demand-policies`,
          params,
          {
            dataMode: 'demo',
            fields: {
              name: `${fields.model.name} · 수요 한도`,
              evidenceRefs: [],
              operatingRevisionId: model.revision.id,
              policy: fields.demandPolicy,
            },
          },
          'operating-demand',
          key,
        ),
        'demand_policy',
        service,
      )
      return { fields, model, demand }
    }
    const baseline = definition.key === 'CS-B05' ? await make('baseline') : undefined
    const current = await make()
    let redeployment: View | undefined
    if (definition.key === 'CS-B06') {
      const cap = current.fields.model.model.capacities[0]!
      const plan = parse(
        await commands.send(
          routes.redeploymentCreate,
          `${base}/redeployment-plans`,
          params,
          {
            dataMode: 'demo',
            fields: {
              name: '확보 시간의 재투입 계획',
              evidenceRefs: [],
              operatingRevisionId: current.model.revision.id,
              sources: [{ capacityId: cap.id, minutes: current.fields.redeploymentMinutes[0] }],
            },
          },
          'redeployment-plan',
          definition.key,
        ),
        'redeployment_plan',
        service,
      )
      const target = services.get('U02')!
      redeployment = parse(
        await commands.send(
          routes.eventAppend,
          `${base}/redeployment-plans/${plan.identity.id}/events`,
          { ...params, recordId: plan.identity.id },
          {
            dataMode: 'demo',
            expectedRevisionId: plan.revision.id,
            expectedGeneration: plan.identity.generation,
            event: {
              capacitySourceId: cap.capacitySourceId,
              targetServiceId: target.entityId,
              targetServiceRevisionId: target.revisionId,
              roleId: cap.roleId,
              minutes: current.fields.redeploymentMinutes[0],
              stage: 'planned',
              previousEventId: null,
              evidenceRef: null,
              execution: null,
              laborDatasetRevisionId: null,
              claimBasis: 'planned',
            },
          },
          'redeployment-event',
          definition.key,
        ),
        'redeployment_plan',
        service,
      )
    }
    prepared.push({
      catalogKey: definition.key,
      serviceId: service.entityId,
      period: current.fields.model.assisted.demand.period,
      model: current.model,
      demand: current.demand,
      baseline: baseline ? { model: baseline.model, demand: baseline.demand } : undefined,
      redeployment,
    })
  }
  return prepared
}
