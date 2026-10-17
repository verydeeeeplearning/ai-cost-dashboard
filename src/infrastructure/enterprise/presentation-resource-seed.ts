import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import {
  resourcePoolRevisionSchema,
  resourceAllocationRevisionSchema,
  resourceUsageRevisionSchema,
  investmentMoneySchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  createEnterpriseInvestmentRoutes,
  type EnterpriseInvestmentApiDependencies,
} from '@/infrastructure/http/routes/enterprise-investments-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'

const allocationSchema = z.strictObject({
  revision: resourceAllocationRevisionSchema,
  result: z.strictObject({
    total: investmentMoneySchema,
    allocations: z.array(z.strictObject({ id: z.uuid(), amount: investmentMoneySchema })),
    unallocated: investmentMoneySchema,
    policy: z.strictObject({ kind: z.enum(['fixed_ratio', 'weighted']), minorUnit: z.string() }),
  }),
})

export async function seedPresentationResourceCases(
  deps: EnterpriseInvestmentApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
  },
) {
  if (!deps.idempotency || !evidenceDeps.idempotency)
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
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
  const actor = await deps.currentActor.current()
  await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    for (const definition of dataset.services) {
      const pin = services.get(definition.key)
      const revision = pin ? await tx.services.getRevision(scope, pin.revisionId) : null
      const identity = pin ? await tx.services.getById(scope, pin.entityId) : null
      if (
        !pin ||
        !revision ||
        !identity ||
        identity.archivedAt !== null ||
        revision.entityId !== pin.entityId ||
        revision.name !== definition.name
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  })
  const routes = createEnterpriseInvestmentRoutes(deps)
  const base = `/api/organizations/${scope.organizationId}/enterprise`
  const params = { organizationId: scope.organizationId }
  const prepared = []
  for (const definition of dataset.cases.filter((row) => row.family === 'D')) {
    const key = definition.key
    const period = dataset.planningPeriod
    const populationId = `resource:${input.sessionId}:${key}`
    const unit =
      key === 'CS-D05' ? 'gpu_hour' : ['CS-D03', 'CS-D04'].includes(key) ? 'person_hour' : 'request'
    const amount = key === 'CS-D03' ? '101' : key === 'CS-D04' ? '2000000' : '1000000'
    const uuid = async (kind: string) => {
      const h = await commands.stable(kind, key)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    const periodCostLine = {
      id: await uuid('resource-cost-line'),
      economicEventId: await uuid('resource-economic-event'),
      sourceLineKey: `${key}:shared-cost`,
      recognitionBasis: 'period_cost',
      period,
      inclusion: 'included',
      exclusionReason: null,
      includedInEconomicEventId: null,
      cost: { status: 'calculated', value: { amount, currency: 'KRW' } },
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
    }
    const costLines = [periodCostLine]
    if (key === 'CS-D04')
      costLines.push({
        ...periodCostLine,
        id: await uuid('resource-cash-cost-line'),
        recognitionBasis: 'cash',
      })
    const pool = z
      .strictObject({ identity: businessServiceSchema, revision: resourcePoolRevisionSchema })
      .parse(
        await commands.send(
          routes.resourceCreate,
          `${base}/resource-pools`,
          params,
          {
            dataMode: 'demo',
            fields: {
              name: key === 'CS-D04' ? '검색·개발 공유 기반 S' : definition.title,
              lifecycle: 'available',
              kind:
                key === 'CS-D05'
                  ? 'gpu'
                  : key === 'CS-D01'
                    ? 'api_commitment'
                    : ['CS-D03', 'CS-D04'].includes(key)
                      ? 'support'
                      : 'software',
              period,
              unit,
              populationId,
              capacity:
                key === 'CS-D05' ? { value: '100', unit: 'gpu_hour', populationId, period } : null,
              currency: 'KRW',
              costLines,
            },
          },
          'resource-pool',
          key,
        ),
      )
    if (
      pool.identity.organizationId !== scope.organizationId ||
      pool.identity.dataMode !== 'demo' ||
      pool.revision.organizationId !== scope.organizationId ||
      pool.revision.dataMode !== 'demo' ||
      pool.identity.id !== pool.revision.entityId ||
      pool.identity.currentRevisionId !== pool.revision.id
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const recipients = (key === 'CS-D06' ? ['U03', 'U12'] : ['U02', 'U04', 'U09']).map((k) =>
      services.get(k)!,
    )
    if (key === 'CS-D03') recipients.sort((a, b) => a.revisionId.localeCompare(b.revisionId))
    const allocations: z.infer<typeof allocationSchema>[] = []
    const allocate = async (
      weights: string[],
      policy: 'fixed_ratio' | 'weighted',
      revised = false,
    ) => {
      const previous = allocations.at(-1)?.revision
      const fields = {
        poolRevisionId: pool.revision.id,
        sourceCostLineId: pool.revision.costLines[0]!.id,
        policy: { kind: policy, minorUnit: '1' },
        recipients: weights.map((weight, i) => ({
          serviceRevisionId: recipients[i]!.revisionId,
          weight,
        })),
      }
      const value = allocationSchema.parse(
        await commands.send(
          revised ? routes.resourceAllocationRevise : routes.resourceAllocationCreate,
          revised
            ? `${base}/resource-allocations/${previous!.entityId}/revisions`
            : `${base}/resource-allocations`,
          revised ? { ...params, allocationId: previous!.entityId } : params,
          {
            dataMode: 'demo',
            fields,
            ...(revised
              ? { expectedRevisionId: previous!.id, expectedGeneration: previous!.revisionNo }
              : {}),
          },
          revised ? 'resource-allocation-revised' : 'resource-allocation',
          key,
        ),
      )
      if (
        value.revision.poolRevisionId !== pool.revision.id ||
        value.revision.organizationId !== scope.organizationId ||
        value.revision.dataMode !== 'demo'
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      allocations.push(value)
    }
    if (key === 'CS-D01') await allocate(['0.6', '0.3'], 'fixed_ratio')
    if (key === 'CS-D02') await allocate(['2', '3', '5'], 'weighted')
    if (key === 'CS-D03') await allocate(['1', '1', '1'], 'weighted')
    if (key === 'CS-D04') await allocate(['1', '1'], 'weighted')
    if (key === 'CS-D06') {
      await allocate(['2', '3'], 'weighted')
      await allocate(['3', '2'], 'weighted', true)
    }
    const usages = []
    const evidence = []
    if (key === 'CS-D05')
      for (const [serviceKey, quantity] of [
        ['U09', '60'],
        ['U04', '50'],
      ] as const) {
        const service = services.get(serviceKey)!
        for (const kind of ['demand', 'reservation'] as const) {
          const evidenceKey = `${key}:${serviceKey}:${kind}`
          const fixed = await seedPresentationAssumptionEvidence(evidenceDeps, {
            ...input,
            key: evidenceKey,
            title: `${dataset.services.find((row) => row.key === serviceKey)!.name} · ${kind === 'demand' ? '수요' : '예약'} 계획`,
            unit: 'gpu_hour',
            population: populationId,
            boundary: `${period.start} 이상 ${period.end} 미만; ${quantity} GPU시간; 종류 ${kind}; 자료판 ${dataset.version}`,
            target: {
              type: 'resource_pool',
              entityId: pool.identity.id,
              revisionId: pool.revision.id,
            },
          })
          evidence.push(fixed)
          const usage = resourceUsageRevisionSchema.parse(
            await commands.send(
              routes.resourceUsageSourceCreate,
              `${base}/resource-usage-sources`,
              params,
              {
                dataMode: 'demo',
                source: {
                  poolRevisionId: pool.revision.id,
                  serviceId: service.entityId,
                  serviceRevisionId: service.revisionId,
                  kind,
                  quantity: { value: quantity, unit: 'gpu_hour', period, populationId },
                  measurementDatasetRevisionId: null,
                  datumBasis: 'assumed',
                  completeness: 'complete',
                  syntheticDependency: true,
                  evidence: [fixed.ref],
                },
              },
              'resource-usage',
              evidenceKey,
            ),
          )
          if (
            usage.poolRevisionId !== pool.revision.id ||
            usage.serviceRevisionId !== service.revisionId ||
            usage.organizationId !== scope.organizationId ||
            usage.dataMode !== 'demo'
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          usages.push(usage)
        }
      }
    prepared.push({
      catalogKey: key,
      serviceId: services.get(definition.serviceKey)!.entityId,
      period,
      pool,
      allocations,
      usages,
      evidence,
    })
  }
  return prepared
}
