import 'server-only'
import { z } from 'zod'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import { commercialContractRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  createEnterpriseInvestmentRoutes,
  type EnterpriseInvestmentApiDependencies,
} from '@/infrastructure/http/routes/enterprise-investments-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'

export async function seedPresentationContractCases(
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
  const viewSchema = z.strictObject({
    identity: businessServiceSchema,
    revision: commercialContractRevisionSchema,
  })
  const prepared = []
  for (const definition of dataset.cases.filter((row) => row.family === 'E')) {
    const key = definition.key
    const service = services.get(definition.serviceKey)!
    const period = dataset.planningPeriod
    const variants =
      key === 'CS-E01'
        ? ['demand-20000', 'demand-40000']
        : key === 'CS-E03'
          ? ['current', 'replacement']
          : ['current']
    const contracts: z.infer<typeof viewSchema>[] = []
    const evidence = []
    for (const variant of variants) {
      const currency = key === 'CS-E05' ? 'USD' : 'KRW'
      const monthlyAmount =
        key === 'CS-E01'
          ? Decimal.parse(variant === 'demand-20000' ? '20000' : '40000')
              .times(Decimal.parse('25'))
              .toString()
          : key === 'CS-E05'
            ? '1000'
            : variant === 'replacement'
              ? '700000'
              : '1000000'
      const payments =
        key === 'CS-E02'
          ? [
              { id: 'prepayment', at: '2026-10-01T00:00:00+09:00', amount: '3000000' },
              { id: 'next-payment', at: '2026-12-01T00:00:00+09:00', amount: '1000000' },
            ]
          : ['10', '11', '12'].map((month) => ({
              id: `monthly-${month}`,
              at: `2026-${month}-01T00:00:00+09:00`,
              amount: monthlyAmount,
            }))
      if (key === 'CS-E03' && variant === 'replacement')
        payments.push(
          { id: 'termination-charge', at: '2026-10-01T00:00:00+09:00', amount: '2000000' },
          { id: 'overlap-current-provider', at: '2026-10-01T00:00:00+09:00', amount: '1000000' },
        )
      const assumptions = {
        key,
        variant,
        currency,
        monthlyDemand: key === 'CS-E01' ? variant.slice('demand-'.length) : null,
        unitRate: key === 'CS-E01' ? '25' : null,
        payments,
        prepayment:
          key === 'CS-E02'
            ? {
                amount: '3000000',
                serviceMonths: 3,
                elapsedMonths: 1,
                refund: 'non_refundable',
                opening: '120000',
                consumed: '40000',
                closing: '80000',
                unit: 'request',
                sku: 'shared-search',
                region: 'kr',
              }
            : null,
        transitionDates: key === 'CS-E04' ? ['2026-10-01', '2026-11-01', '2026-12-01'] : [],
        overlapMonths: key === 'CS-E03' ? 1 : null,
        recognitionPolicy: null,
        paymentConfidence: 'hypothesis',
      }
      const fixed = await seedPresentationAssumptionEvidence(evidenceDeps, {
        ...input,
        key: `${key}:${variant}`,
        title: `${definition.title} · ${variant === 'replacement' ? '변경 조건' : key === 'CS-E01' ? `${assumptions.monthlyDemand}건` : '공급 조건'}`,
        unit: currency,
        population: `${definition.serviceKey}:${dataset.version}`,
        boundary: JSON.stringify(assumptions),
        target: {
          type: 'business_service',
          entityId: service.entityId,
          revisionId: service.revisionId,
        },
      })
      evidence.push(fixed)
      const saved = viewSchema.parse(
        await commands.send(
          routes.contractCreate,
          `${base}/commercial-contracts`,
          {
            organizationId: scope.organizationId,
          },
          {
            dataMode: 'demo',
            fields: {
              name: fixed.source.publisher,
              counterparty: '공급 조건 검토',
              status: 'hypothesis',
              currency,
              effectivePeriod: period,
              publicPriceReleaseId: null,
              executedAt: null,
              renewalNoticeAt: key === 'CS-E06' ? '2026-10-15T17:00:00+09:00' : null,
              renewalNoticeTimeZone: key === 'CS-E06' ? 'Asia/Seoul' : null,
              termination:
                key === 'CS-E06' ? 'unknown' : key === 'CS-E02' ? 'non_cancellable' : 'cancellable',
              recognitionPolicyRevisionId: null,
              paymentEvents: payments.map((payment) => ({
                id: `${key}:${variant}:${payment.id}`,
                at: payment.at,
                amount: { amount: `-${payment.amount}`, currency },
                kind: 'payment',
                paymentStatus: 'due',
                confidence: 'hypothesis',
                evidence: [fixed.ref],
              })),
              evidence: [fixed.ref],
            },
          },
          'commercial-contract',
          `${key}:${variant}`,
        ),
      )
      if (
        saved.identity.organizationId !== scope.organizationId ||
        saved.identity.dataMode !== 'demo' ||
        saved.revision.organizationId !== scope.organizationId ||
        saved.revision.dataMode !== 'demo' ||
        saved.identity.id !== saved.revision.entityId ||
        saved.identity.currentRevisionId !== saved.revision.id
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      contracts.push(saved)
    }
    prepared.push({ catalogKey: key, serviceId: service.entityId, period, contracts, evidence })
  }
  return prepared
}
