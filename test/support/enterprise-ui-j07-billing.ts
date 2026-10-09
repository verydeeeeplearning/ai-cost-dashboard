import { randomUUID } from 'node:crypto'
import type { RequestContext } from '@/application/platform/request-context'
import type { createUiV6V7Fixture } from './enterprise-ui-v6v7-fixture'
import { fixture as costFixture } from '../unit/domain/tca/ledger-fixture'
import { measurementDefinition } from './enterprise-measurements'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { billingDemoFixture } from '@/infrastructure/enterprise/billing-demo-fixtures'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
/** parent billing-production seed의 고정 원장/정의만 own 격리DB에 구성한다. 원문·admission은 실제 HTTP로 생성한다. */
export async function seedJ07Billing(
  database: Awaited<ReturnType<typeof createUiV6V7Fixture>>['database'],
  context: RequestContext,
) {
  if (context.actor.kind !== 'user') throw new Error('합성 user actor 필요')
  const userId = context.actor.userId
  const scope = {
      organizationId: context.actor.memberships[0]!.organizationId,
      dataMode: 'demo' as const,
    },
    now = () => context.now.toISOString(),
    ids = { next: randomUUID },
    hasher = new Sha256Hasher(),
    common = new DrizzleEnterpriseUnitOfWork(database.db)
  const period = billingDemoFixture('B-CASH-BASE').period
  const service = await new BusinessServices({
    unitOfWork: common,
    ids,
    hasher,
    capabilities: enterpriseCapabilities({ services: true }),
  }).create(context, {
    scope,
    fields: {
      name: '합성 청구 비교',
      purpose: '격리 저장 검증',
      ownerRole: '시연 담당',
      consumerScope: '합성 업무',
      organizationalUnitId: null,
      effectivePeriod: period,
    },
  })
  const definitionInput = {
      ...measurementDefinition,
      ...scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: service.service.id,
      period,
      reworkDeadline: '2026-11-30T00:00:00.000Z',
      createdBy: userId,
      createdAt: now(),
    },
    definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
  const source = costFixture(),
    meta = { ...scope, createdAt: now(), createdBy: userId },
    boundaryInput = {
      ...source.boundary,
      ...meta,
      id: randomUUID(),
      entityId: randomUUID(),
      target: {
        type: 'service' as const,
        serviceId: service.service.id,
        serviceRevisionId: service.revision.id,
      },
      period,
      reportingCurrency: 'USD',
      expectedInputs: [
        {
          key: source.ledger.lines[0]!.sourceLineKey,
          categoryId: 'model_api' as const,
          required: true,
        },
      ],
    },
    boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
  const inputLine = {
      ...source.ledger.lines[0]!,
      ...meta,
      id: randomUUID(),
      entityId: randomUUID(),
      economicEventId: randomUUID(),
      boundaryRevisionId: boundary.id,
      servicePeriod: period,
      cashDate: period.start,
      scope: { kind: 'unallocated' as const },
      originalAmount: calculatedCost(Money.of(Decimal.parse('25'), 'USD')),
    },
    line = { ...inputLine, payloadHash: computeTcaRevisionHash(inputLine) }
  const ledgerInput = {
      ...source.ledger,
      ...meta,
      id: randomUUID(),
      entityId: randomUUID(),
      boundaryRevisionId: boundary.id,
      lines: [line],
    },
    ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
  await common.writeSnapshot(async (tx) => {
    await tx.measurements.insertOutcomeDefinition(definition)
    await tx.costLedgers.insertLedger({
      ...scope,
      id: ledger.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: now(),
      updatedAt: now(),
      createdBy: userId,
    })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    await tx.costLedgers.insertCostLineRevision(line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(scope, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('ledger fixture CAS')
  })
  const fields: Omit<BillingMappingFields, 'admissionIds' | 'rowRules'> = {
    dataMode: 'demo',
    serviceId: service.service.id,
    serviceRevisionId: service.revision.id,
    planLedgerRevisionId: ledger.id,
    boundaryRevisionId: boundary.id,
    definitionRevisionId: definition.id,
    selectedCostLineRevisionIds: [line.id],
    components: ['charge'],
    outcomeDatasetRevisionId: null,
    valueRevisionIds: [],
    economicEvaluationRevisionId: null,
  }
  return { fields, service, definition }
}
